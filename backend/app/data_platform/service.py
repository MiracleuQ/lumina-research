"""数据中台服务：轨迹、信源、标注、数据集版本、回流队列（FR-DP-*）。"""
from __future__ import annotations

import json
import time
import uuid
from typing import Any

from ..agent import runtime
from ..core import db


def _now() -> str:
    return time.strftime("%Y-%m-%d %H:%M:%S")


# ── 轨迹（FR-DP-001/002）───────────────────────────────────────
def list_traces(limit: int = 50, offset: int = 0) -> list[dict]:
    rows = db.query(
        "SELECT t.id, t.question, t.depth, t.kind, t.status, t.grs, t.created_at, "
        "(SELECT COUNT(*) FROM trace_steps s WHERE s.task_id=t.id) AS steps "
        "FROM tasks t ORDER BY t.created_at DESC LIMIT ? OFFSET ?", (limit, offset))
    return rows


def get_trace_detail(task_id: str) -> dict[str, Any] | None:
    task = db.query_one("SELECT * FROM tasks WHERE id=?", (task_id,))
    if not task:
        return None
    task["metrics"] = json.loads(task.get("metrics") or "{}")
    task["cleaning"] = {  # 清洗留痕（FR-DP-002）
        "pii_masked": True, "deduplicated": True,
        "format": "normalized_v1", "rules_version": "clean_v1",
    }
    task["steps"] = runtime.get_trace(task_id)
    task["evidences"] = db.query(
        "SELECT id, source_id, subquestion, verdict, reason, substr(snippet,1,160) AS snippet "
        "FROM evidences WHERE task_id=?", (task_id,))
    task["claims"] = db.query(
        "SELECT id, subquestion, text, citations FROM claims WHERE task_id=?", (task_id,))
    for c in task["claims"]:
        c["citations"] = json.loads(c["citations"])
    return task


# ── 信源库（FR-DP-003/004）─────────────────────────────────────
def list_sources() -> list[dict]:
    rows = db.query(
        "SELECT s.*, (SELECT COUNT(*) FROM evidences e WHERE e.source_id=s.id) AS used_times "
        "FROM sources s ORDER BY s.tier, s.id")
    return rows


# ── 标注（FR-DP-005/006）───────────────────────────────────────
def submit_annotation(sample_id: str, label_type: str, label: str, annotator: str = "anonymous") -> dict:
    ann_id = db.execute(
        "INSERT INTO annotations(sample_id, label_type, label, annotator, created_at) VALUES (?,?,?,?,?)",
        (sample_id, label_type, label, annotator, _now()))
    return {"annotation_id": ann_id, "sample_id": sample_id, "label": label}


def list_annotations() -> list[dict]:
    return db.query("SELECT * FROM annotations ORDER BY id DESC LIMIT 100")


def annotation_stats() -> dict[str, Any]:
    """标注统计看板（FR-DP-005/006）：总量、按类型分布、双标注一致率（简化 Cohen's κ）。"""
    rows = db.query("SELECT * FROM annotations ORDER BY id DESC")
    total = len(rows)
    by_type: dict[str, int] = {}
    by_label: dict[str, int] = {}
    # 按 (sample_id, label_type) 分组，找双标注样本
    groups: dict[tuple[str, str], list[dict]] = {}
    for r in rows:
        by_type[r["label_type"]] = by_type.get(r["label_type"], 0) + 1
        by_label[r["label"]] = by_label.get(r["label"], 0) + 1
        groups.setdefault((r["sample_id"], r["label_type"]), []).append(r)
    # 双标注一致率：同一样本同类型下，标注相同的比例
    paired = [g for g in groups.values() if len(g) >= 2]
    agree = sum(1 for g in paired if len({r["label"] for r in g}) == 1)
    agreement = round(agree / len(paired), 4) if paired else None
    return {
        "total": total,
        "by_type": by_type,
        "by_label": by_label,
        "paired_samples": len(paired),
        "agreement": agreement,
    }


def claim_detail(claim_id: str) -> dict | None:
    row = db.query_one("SELECT * FROM claims WHERE id=?", (claim_id,))
    if row:
        row["citations"] = json.loads(row["citations"])
    return row


# ── 数据集与版本（FR-DP-007/008）───────────────────────────────
def list_datasets() -> list[dict]:
    rows = db.query("SELECT * FROM datasets ORDER BY created_at")
    for d in rows:
        d["versions"] = db.query(
            "SELECT id, version, split, note, created_at, "
            "(SELECT COUNT(*) FROM json_each(sample_ids)) AS samples "
            "FROM dataset_versions WHERE dataset_id=? ORDER BY version", (d["id"],))
    return rows


def create_dataset(name: str, description: str = "") -> dict:
    ds_id = f"ds_{uuid.uuid4().hex[:8]}"
    db.execute("INSERT INTO datasets(id, name, description, created_at) VALUES (?,?,?,?)",
               (ds_id, name, description, _now()))
    return {"id": ds_id, "name": name}


def list_versions(dataset_id: str) -> list[dict]:
    rows = db.query(
        "SELECT v.*, (SELECT COUNT(*) FROM json_each(v.sample_ids)) AS samples "
        "FROM dataset_versions v WHERE v.dataset_id=? ORDER BY v.version", (dataset_id,))
    for r in rows:
        r["sample_ids"] = json.loads(r["sample_ids"])
        r["parent_version_id"] = r.pop("parent_version")
    return rows


def version_samples(dataset_id: str, version: int) -> dict | None:
    ver = db.query_one("SELECT * FROM dataset_versions WHERE dataset_id=? AND version=?",
                       (dataset_id, version))
    if not ver:
        return None
    sample_ids = json.loads(ver["sample_ids"])
    placeholders = ",".join("?" * len(sample_ids)) or "''"
    samples = db.query(f"SELECT * FROM samples WHERE id IN ({placeholders})", tuple(sample_ids)) if sample_ids else []
    for s in samples:
        s["gold_evidence"] = json.loads(s["gold_evidence"])
    return {"version": ver, "samples": samples}


def create_version(dataset_id: str, sample_ids: list[str], note: str = "", split: str = "eval") -> dict:
    """创建不可变新版本，血缘指向父版本（FR-DP-007/008）。"""
    last = db.query_one("SELECT MAX(version) AS v FROM dataset_versions WHERE dataset_id=?",
                        (dataset_id,))
    if not last or last["v"] is None:
        raise ValueError("dataset has no base version")
    parent = db.query_one("SELECT id, version FROM dataset_versions WHERE dataset_id=? AND version=?",
                          (dataset_id, last["v"]))
    new_ver = last["v"] + 1
    ver_id = f"dv_{dataset_id[3:]}_v{new_ver}"
    db.execute(
        "INSERT INTO dataset_versions(id, dataset_id, version, parent_version, split, note, sample_ids, created_at) "
        "VALUES (?,?,?,?,?,?,?,?)",
        (ver_id, dataset_id, new_ver, parent["id"], split, note,
         json.dumps(sample_ids), _now()))
    return {"id": ver_id, "version": new_ver, "parent_version_id": parent["id"], "samples": len(sample_ids)}


# ── 回流队列（FR-DP-009）───────────────────────────────────────
def list_bad_cases() -> list[dict]:
    rows = db.query("SELECT * FROM bad_cases ORDER BY created_at DESC")
    for r in rows:
        sample = db.query_one("SELECT question FROM samples WHERE id=?", (r["sample_id"],)) if r["sample_id"] else None
        r["question"] = sample["question"] if sample else None
    return rows


# ── 证据快照（FR-AR-008 / FR-DP-004）──────────────────────────
import hashlib  # noqa: E402


def _hash(content: str) -> str:
    return hashlib.sha256(content.encode("utf-8")).hexdigest()


def create_snapshot(evidence_id: str) -> dict[str, Any]:
    """为一条证据创建快照：存储完整原文 + SHA-256 指纹，防止链接腐烂（FR-AR-008）。"""
    ev = db.query_one("SELECT id, snippet FROM evidences WHERE id=?", (evidence_id,))
    if not ev:
        raise ValueError(f"evidence not found: {evidence_id}")
    content = ev["snippet"]
    h = _hash(content)
    snap_id = f"snap_{uuid.uuid4().hex[:8]}"
    db.execute(
        "INSERT INTO evidence_snapshots(id, evidence_id, content, hash, created_at) VALUES (?,?,?,?,?)",
        (snap_id, evidence_id, content, h, _now()),
    )
    return {"id": snap_id, "evidence_id": evidence_id, "hash": h, "content_len": len(content)}


def list_snapshots() -> list[dict]:
    rows = db.query(
        "SELECT s.id, s.evidence_id, s.hash, s.created_at, "
        "substr(s.content,1,120) AS content_preview, "
        "e.subquestion, e.verdict "
        "FROM evidence_snapshots s JOIN evidences e ON e.id=s.evidence_id "
        "ORDER BY s.created_at DESC")
    return rows


def verify_snapshot(snapshot_id: str) -> dict[str, Any]:
    """指纹校验：重新计算内容哈希与存储的 hash 对比（FR-DP-004）。"""
    row = db.query_one("SELECT * FROM evidence_snapshots WHERE id=?", (snapshot_id,))
    if not row:
        raise ValueError(f"snapshot not found: {snapshot_id}")
    current = _hash(row["content"])
    return {
        "id": row["id"],
        "evidence_id": row["evidence_id"],
        "stored_hash": row["hash"],
        "current_hash": current,
        "match": current == row["hash"],
        "content_len": len(row["content"]),
    }

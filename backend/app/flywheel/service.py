"""数据飞轮服务（FR-FL-001~005）：bad case 回流 → 标注 → 新评测集 → 回归验证。"""
from __future__ import annotations

import json
import time
import uuid
from typing import Any

from ..core import db


def _now() -> str:
    return time.strftime("%Y-%m-%d %H:%M:%S")


def add_bad_case(eval_run_id: str, sample_id: str, reason: str) -> dict:
    """FR-FL-001：评测结果回流入队。"""
    run = db.query_one("SELECT id FROM eval_runs WHERE id=?", (eval_run_id,))
    if not run:
        raise ValueError("eval run not found")
    # 幂等：同一样本同原因不重复入队
    dup = db.query_one("SELECT id FROM bad_cases WHERE source_run_id=? AND sample_id=? AND reason=?",
                       (eval_run_id, sample_id, reason))
    if dup:
        return {"id": dup["id"], "duplicated": True}
    bc_id = f"bc_{uuid.uuid4().hex[:8]}"
    db.execute(
        "INSERT INTO bad_cases(id, source_run_id, sample_id, task_id, reason, status, created_at) "
        "VALUES (?,?,?,?,?,'queue',?)",
        (bc_id, eval_run_id, sample_id, None, reason, _now()))
    return {"id": bc_id, "duplicated": False}


def promote_bad_case(bad_case_id: str, dataset_id: str, note: str = "") -> dict:
    """FR-FL-002：队列样本升级为新数据集版本（不可变、血缘指向父版本）。"""
    bc = db.query_one("SELECT * FROM bad_cases WHERE id=?", (bad_case_id,))
    if not bc:
        raise ValueError("bad case not found")
    if bc["status"] == "dataset":
        return {"id": bad_case_id, "status": "dataset", "note": "already promoted"}
    last = db.query_one("SELECT MAX(version) AS v FROM dataset_versions WHERE dataset_id=?", (dataset_id,))
    if not last or last["v"] is None:
        raise ValueError("dataset has no base version")
    parent_id = db.query_one("SELECT id FROM dataset_versions WHERE dataset_id=? AND version=?",
                             (dataset_id, last["v"]))["id"]
    new_ver = last["v"] + 1
    # 并入父版本样本 + 新增回流样本
    parent_samples = json.loads(db.query_one(
        "SELECT sample_ids FROM dataset_versions WHERE id=?", (parent_id,))["sample_ids"])
    if bc["sample_id"] not in parent_samples:
        parent_samples.append(bc["sample_id"])
    ver_id = f"dv_{dataset_id[3:]}_v{new_ver}"
    db.execute(
        "INSERT INTO dataset_versions(id, dataset_id, version, parent_version, split, note, sample_ids, created_at) "
        "VALUES (?,?,?,?,?,?,?,?)",
        (ver_id, dataset_id, new_ver, parent_id, "eval",
         note or f"回流升级：{bc['sample_id']}（{bc['reason']}）",
         json.dumps(parent_samples), _now()))
    db.execute("UPDATE bad_cases SET status='dataset', dataset_version_id=? WHERE id=?", (ver_id, bad_case_id))
    return {"id": bad_case_id, "status": "dataset", "new_version_id": ver_id, "version": new_ver}


def loop_metrics() -> dict[str, Any]:
    """FR-FL-005：飞轮健康度。"""
    total = db.query_one("SELECT COUNT(*) AS n FROM bad_cases")["n"]
    queued = db.query_one("SELECT COUNT(*) AS n FROM bad_cases WHERE status='queue'")["n"]
    promoted = db.query_one("SELECT COUNT(*) AS n FROM bad_cases WHERE status='dataset'")["n"]
    versions = db.query_one("SELECT COUNT(*) AS n FROM dataset_versions")["n"]
    annotations = db.query_one("SELECT COUNT(*) AS n FROM annotations")["n"]
    runs = db.query_one("SELECT COUNT(*) AS n FROM eval_runs")["n"]
    return {
        "bad_cases_total": total,
        "queue_pending": queued,
        "promoted": promoted,
        "conversion_rate": round(promoted / total, 4) if total else 0.0,
        "dataset_versions": versions,
        "annotations": annotations,
        "eval_runs": runs,
        "flywheel_stage": "采集 → 清洗 → 标注 → 评测集 → 回归（闭环）",
    }


def seed_bad_cases_from_run(run_id: str) -> int:
    """把一次评测中的 bad case 自动入队（FR-DP-009 / FR-FL-001 联动）。"""
    rows = db.query("SELECT sample_id, grs, metrics FROM eval_run_samples WHERE run_id=? AND bad_case=1", (run_id,))
    added = 0
    for r in rows:
        m = json.loads(r["metrics"] or "{}")
        reason = (f"grs={r['grs']:.2f} 低于阈值" if r["grs"] < 0.65
                  else f"grounding={m.get('grounding', 0):.2f} 引用支撑不足")
        result = add_bad_case(run_id, r["sample_id"], reason)
        if not result.get("duplicated"):
            added += 1
    return added

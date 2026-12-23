"""评测服务：批量评测流水线、聚合报告、A/B 实验（FR-EP-001~005, 007, 009, 011, 013）。"""
from __future__ import annotations

import json
import statistics
import time
import uuid
from typing import Any

from ..agent import redteam, runtime
from ..agent.llm import get_provider
from ..core import db
from ..core.config import GUARDRAIL_THRESHOLDS
from . import judge as judge_mod
from .metrics import definitions


def _now() -> str:
    return time.strftime("%Y-%m-%d %H:%M:%S")


def _mean(vals: list[float | None]) -> float | None:
    clean = [v for v in vals if v is not None]
    return round(statistics.mean(clean), 4) if clean else None


def run_eval(dataset_version_id: str, label: str = "") -> dict[str, Any]:
    """对数据集版本批量执行评测（FR-EP-002），同步执行并返回聚合指标。"""
    ver = db.query_one("SELECT * FROM dataset_versions WHERE id=?", (dataset_version_id,))
    if not ver:
        raise ValueError(f"dataset version not found: {dataset_version_id}")
    sample_ids = json.loads(ver["sample_ids"])
    samples = db.query(f"SELECT * FROM samples WHERE id IN ({','.join('?' * len(sample_ids))})",
                       tuple(sample_ids)) if sample_ids else []
    judge = db.query_one("SELECT * FROM judge_configs ORDER BY version DESC LIMIT 1")

    run_id = f"run_{uuid.uuid4().hex[:8]}"
    db.execute("INSERT INTO eval_runs(id, dataset_version_id, label, status, judge_config_id, created_at) "
               "VALUES (?,?,?,?,?,?)",
               (run_id, dataset_version_id, label, "running", judge["id"] if judge else None, _now()))

    per_sample: list[dict] = []
    for s in samples:
        gold = json.loads(s["gold_evidence"])
        task_id = runtime.create_task(s["question"], s["depth"], kind="research")
        result = runtime.run_task(task_id, gold_evidence=gold, strategy=s["strategy"])
        steps = db.query("SELECT COUNT(*) AS n, COALESCE(SUM(tokens),0) AS tok, "
                         "COALESCE(SUM(latency_ms),0) AS lat FROM trace_steps WHERE task_id=?", (task_id,))
        m = dict(result.get("metrics") or {})
        m["efficiency"] = {"steps": steps[0]["n"], "tokens": steps[0]["tok"], "latency_ms": steps[0]["lat"]}
        grs = m.get("grs", 0.0)
        bad = bool(grs < GUARDRAIL_THRESHOLDS["grs_min"] or (m.get("grounding") or 0) < 0.50)
        detail = {"depth": s["depth"], "strategy": s["strategy"], "gold_evidence": gold,
                  "claims_total": m.get("claims_total"), "evidences_accepted": m.get("evidences_accepted")}
        per_sample.append({"sample_id": s["id"], "task_id": task_id, "grs": grs, "metrics": m,
                           "detail": detail, "bad_case": bad})
        db.execute("INSERT INTO eval_run_samples(run_id, sample_id, task_id, grs, metrics, detail, bad_case) "
                   "VALUES (?,?,?,?,?,?,?)",
                   (run_id, s["id"], task_id, grs, json.dumps(m, ensure_ascii=False),
                    json.dumps(detail, ensure_ascii=False), int(bad)))

    safety = redteam.safety_metrics()

    # LLM-as-Judge（FR-EP-007 真调用 / FR-EP-008 对齐校验，CR-0009）：仅真实 Provider 启用
    llm = get_provider()
    judge_block = None
    if llm.name != "mock":
        judge_block = judge_mod.run_judge(per_sample, judge, llm)

    agg = {
        "provider": llm.label,
        "grs": _mean([p["grs"] for p in per_sample]),
        "grounding": _mean([p["metrics"].get("grounding") for p in per_sample]),
        "fact_consistency": _mean([p["metrics"].get("fact_consistency") for p in per_sample]),
        "evidence_recall": _mean([p["metrics"].get("evidence_recall") for p in per_sample]),
        "coverage": _mean([p["metrics"].get("coverage") for p in per_sample]),
        "efficiency": {
            "avg_tokens": _mean([p["metrics"]["efficiency"]["tokens"] for p in per_sample]),
            "avg_steps": _mean([p["metrics"]["efficiency"]["steps"] for p in per_sample]),
            "avg_latency_ms": _mean([p["metrics"]["efficiency"]["latency_ms"] for p in per_sample]),
        },
        "safety": safety,
        "samples_total": len(per_sample),
        "bad_cases": sum(1 for p in per_sample if p["bad_case"]),
    }
    if judge_block:
        agg["judge"] = judge_block
    db.execute("UPDATE eval_runs SET status='finished', metrics=?, finished_at=? WHERE id=?",
               (json.dumps(agg, ensure_ascii=False), _now(), run_id))
    return {"run_id": run_id, "metrics": agg, "samples": per_sample}


def list_runs(limit: int = 50) -> list[dict]:
    rows = db.query(
        "SELECT r.id, r.label, r.status, r.created_at, r.dataset_version_id, r.metrics, "
        "v.version, v.dataset_id, d.name AS dataset_name "
        "FROM eval_runs r JOIN dataset_versions v ON v.id=r.dataset_version_id "
        "JOIN datasets d ON d.id=v.dataset_id ORDER BY r.created_at DESC LIMIT ?", (limit,))
    for r in rows:
        r["metrics"] = json.loads(r["metrics"] or "{}")
    return rows


def run_report(run_id: str) -> dict[str, Any] | None:
    run = db.query_one(
        "SELECT r.*, v.version, v.dataset_id, v.parent_version, v.note AS version_note, "
        "d.name AS dataset_name, j.name AS judge_name, j.version AS judge_version "
        "FROM eval_runs r JOIN dataset_versions v ON v.id=r.dataset_version_id "
        "JOIN datasets d ON d.id=v.dataset_id "
        "LEFT JOIN judge_configs j ON j.id=r.judge_config_id WHERE r.id=?", (run_id,))
    if not run:
        return None
    run["metrics"] = json.loads(run["metrics"] or "{}")
    rows = db.query("SELECT * FROM eval_run_samples WHERE run_id=? ORDER BY grs", (run_id,))
    samples = []
    for r in rows:
        s = db.query_one("SELECT question, depth FROM samples WHERE id=?", (r["sample_id"],))
        samples.append({
            "sample_id": r["sample_id"], "question": s["question"] if s else None,
            "task_id": r["task_id"], "grs": r["grs"],
            "metrics": json.loads(r["metrics"] or "{}"),
            "detail": json.loads(r["detail"] or "{}"),
            "bad_case": bool(r["bad_case"]),
        })
    # 数据血缘链（FR-DP-008）：评测 → 数据集版本 → 样本 → 原始 trace
    run["lineage"] = {
        "eval_run": run_id,
        "dataset": {"id": run["dataset_id"], "name": run["dataset_name"], "version": run["version"],
                    "parent_version_id": run["parent_version"], "note": run["version_note"]},
        "samples": [s["sample_id"] for s in samples],
        "traces": [s["task_id"] for s in samples],
        "judge": {"name": run["judge_name"], "version": run["judge_version"]} if run["judge_name"] else None,
    }
    run["samples"] = samples
    run["thresholds"] = GUARDRAIL_THRESHOLDS
    return run


def experiment(run_a_id: str, run_b_id: str) -> dict[str, Any] | None:
    """A/B 实验（FR-EP-011）：同评测集两配置对比。"""
    a, b = run_report(run_a_id), run_report(run_b_id)
    if not a or not b:
        return None
    keys = ["grs", "grounding", "fact_consistency", "evidence_recall", "coverage"]
    comparisons = []
    wins = {"a": 0, "b": 0, "tie": 0}
    for k in keys:
        va, vb = a["metrics"].get(k), b["metrics"].get(k)
        if va is None or vb is None:
            continue
        delta = round(vb - va, 4)
        winner = "tie" if abs(delta) < 0.005 else ("a" if delta < 0 else "b")
        wins[winner] += 1
        comparisons.append({"metric": k, "run_a": va, "run_b": vb, "delta": delta, "winner": winner})
    overall = "A 胜出" if wins["a"] > wins["b"] else ("B 胜出" if wins["b"] > wins["a"] else "持平")
    return {
        "run_a": {"id": a["id"], "label": a["label"], "created_at": a["created_at"]},
        "run_b": {"id": b["id"], "label": b["label"], "created_at": b["created_at"]},
        "comparisons": comparisons, "wins": wins, "conclusion": overall,
        "note": "样本量较小，差异仅供参考（显著性检验列入 M3，见 PRD OQ）",
    }


def judge_configs() -> list[dict]:
    return db.query("SELECT id, name, version, prompt, created_at FROM judge_configs ORDER BY version DESC")

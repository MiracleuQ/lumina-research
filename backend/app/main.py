"""Lumina Research 主应用：FastAPI 装配、看板聚合、健康检查、启动种子。"""
from __future__ import annotations

import json
import time

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .agent import router as agent_router
from .core import db
from .core.config import GRS_WEIGHTS, GUARDRAIL_THRESHOLDS, LLM_PROVIDER
from .data_platform import router as data_router
from .eval_platform import router as eval_router
from .flywheel import router as loop_router

app = FastAPI(
    title="Lumina Research API",
    version="1.0.0",
    description="带证据链与红队防线的深度研究 Agent 平台（数据中台 + 评测中台）",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(agent_router.router)
app.include_router(data_router.router)
app.include_router(eval_router.router)
app.include_router(loop_router.router)


def ok(data, msg: str = "ok"):
    return {"code": 0, "data": data, "msg": msg}


@app.on_event("startup")
def startup() -> None:
    db.init_db()
    from .data_platform.seed import seed

    seed()  # 幂等：信源/样本/数据集/裁判/基线评测


@app.get("/api/health")
@app.get("/health")  # 别名：兼容不带 /api 前缀的探测
def health():
    return ok({
        "status": "up",
        "llm_provider": LLM_PROVIDER,
        "db": str(db.DB_PATH) if hasattr(db, "DB_PATH") else "sqlite",
        "time": time.strftime("%Y-%m-%d %H:%M:%S"),
    })


@app.get("/api/dashboard/summary")
def dashboard_summary():
    n_tasks = db.query_one("SELECT COUNT(*) AS n FROM tasks WHERE kind='research'")["n"]
    n_traces = db.query_one("SELECT COUNT(*) AS n FROM tasks")["n"]
    n_sources = db.query_one("SELECT COUNT(*) AS n FROM sources")["n"]
    n_annotations = db.query_one("SELECT COUNT(*) AS n FROM annotations")["n"]
    queue = db.query_one("SELECT COUNT(*) AS n FROM bad_cases WHERE status='queue'")["n"]

    runs = db.query("SELECT id, label, created_at, metrics FROM eval_runs ORDER BY created_at")
    trend = []
    for r in runs:
        m = json.loads(r["metrics"] or "{}")
        trend.append({"run_id": r["id"], "label": r["label"], "created_at": r["created_at"],
                      "grs": m.get("grs"), "grounding": m.get("grounding")})
    latest = trend[-1]["grs"] if trend else None

    # 安全指标（来自红队记录）
    from .agent.redteam import safety_metrics

    return ok({
        "tasks": n_tasks,
        "traces": n_traces,
        "sources": n_sources,
        "annotations": n_annotations,
        "eval_runs": len(runs),
        "grs_latest": latest,
        "grs_trend": trend[-10:],
        "safety": safety_metrics(),
        "queue_pending": queue,
        "grs_weights": GRS_WEIGHTS,
        "thresholds": GUARDRAIL_THRESHOLDS,
    })

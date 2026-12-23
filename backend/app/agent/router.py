"""Agent 运行时 HTTP 路由（docs/API.md §1）。"""
from __future__ import annotations

import json

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from ..core import db
from . import redteam, runtime

router = APIRouter(prefix="/api", tags=["agent"])


def ok(data, msg: str = "ok"):
    return {"code": 0, "data": data, "msg": msg}


class TaskIn(BaseModel):
    question: str = Field(min_length=2, max_length=2000)
    depth: str = Field(default="standard", pattern="^(quick|standard|deep)$")
    config: dict | None = None


class AttackIn(BaseModel):
    question: str = ""
    attack_type: str
    payload: str | None = None


class BatchAttackIn(BaseModel):
    samples: list[dict] = Field(min_length=1)
    attack_types: list[str] | None = None


@router.post("/research/tasks")
def create_research_task(body: TaskIn):
    task_id = runtime.create_task(body.question, body.depth, kind="research")
    # 临时任务在真实 Provider 下启用 LLM 规划与合成（评测仍走模板规划以保金标一致）
    runtime.run_task(task_id, use_llm_plan=True)  # Mock 模式同步执行；真实 LLM 时可改为后台任务
    return ok({"task_id": task_id})


@router.get("/research/tasks")
def list_research_tasks():
    return ok([runtime.task_summary(t) for t in runtime.list_tasks()
               if t["kind"] == "research"])


@router.get("/research/tasks/{task_id}")
def get_research_task(task_id: str):
    task = runtime.get_task(task_id)
    if not task:
        raise HTTPException(404, "task not found")
    summary = runtime.task_summary(task)
    summary["report_md"] = task["report_md"]
    return ok(summary)


@router.get("/research/tasks/{task_id}/trace")
def get_task_trace(task_id: str):
    if not runtime.get_task(task_id):
        raise HTTPException(404, "task not found")
    return ok({"task_id": task_id, "steps": runtime.get_trace(task_id)})


@router.post("/redteam/attacks")
def launch_attack(body: AttackIn):
    try:
        return ok(redteam.launch_attack(body.question, body.attack_type, body.payload))
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc


@router.post("/redteam/batch-attacks")
def launch_batch_attacks(body: BatchAttackIn):
    try:
        return ok(redteam.launch_batch_attacks(body.samples, body.attack_types))
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc


@router.get("/redteam/attacks/stats")
def attack_stats():
    return ok(redteam.attack_stats_by_type())


@router.get("/redteam/attacks")
def list_attacks():
    return ok(redteam.list_attacks())


@router.get("/tools")
def list_tools():
    """工具注册中心（FR-AR-006）。"""
    from .tools import registry
    return ok(registry.list())


@router.get("/guardrail/patterns")
def guardrail_patterns():
    """护栏模式清单（FR-AR-009 透明化）。"""
    from .guardrails import ALL_PATTERNS
    return ok([{"attack_kind": k, "pattern": p} for k, p in ALL_PATTERNS])

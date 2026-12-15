"""数据飞轮 HTTP 路由（docs/API.md §4）。"""
from __future__ import annotations

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from . import service

router = APIRouter(prefix="/api/loop", tags=["loop"])


def ok(data, msg: str = "ok"):
    return {"code": 0, "data": data, "msg": msg}


class BadCaseIn(BaseModel):
    eval_run_id: str
    sample_id: str
    reason: str = ""


class PromoteIn(BaseModel):
    dataset_id: str
    note: str = ""


@router.post("/bad-cases")
def add_bad_case(body: BadCaseIn):
    try:
        return ok(service.add_bad_case(body.eval_run_id, body.sample_id, body.reason))
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc


@router.post("/bad-cases/{bad_case_id}/promote")
def promote(bad_case_id: str, body: PromoteIn):
    try:
        return ok(service.promote_bad_case(bad_case_id, body.dataset_id, body.note))
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc


@router.post("/auto-harvest/{run_id}")
def auto_harvest(run_id: str):
    """一键把评测中的 bad case 全部入队（FR-FL-001 半自动模式）。"""
    try:
        added = service.seed_bad_cases_from_run(run_id)
        return ok({"added": added})
    except Exception as exc:
        raise HTTPException(400, str(exc)) from exc


@router.get("/metrics")
def loop_metrics():
    return ok(service.loop_metrics())

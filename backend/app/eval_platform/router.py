"""评测中台 HTTP 路由（docs/API.md §3）。"""
from __future__ import annotations

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from . import metrics, service

router = APIRouter(prefix="/api/eval", tags=["eval"])


def ok(data, msg: str = "ok"):
    return {"code": 0, "data": data, "msg": msg}


class RunIn(BaseModel):
    dataset_version_id: str
    label: str = ""


class ExperimentIn(BaseModel):
    run_a_id: str
    run_b_id: str


@router.get("/metrics")
def metric_definitions():
    return ok(metrics.definitions())


@router.get("/runs")
def runs():
    return ok(service.list_runs())


@router.post("/runs")
def create_run(body: RunIn):
    try:
        return ok(service.run_eval(body.dataset_version_id, body.label))
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc


@router.get("/runs/{run_id}")
def report(run_id: str):
    result = service.run_report(run_id)
    if not result:
        raise HTTPException(404, "run not found")
    return ok(result)


@router.post("/experiments")
def experiment(body: ExperimentIn):
    result = service.experiment(body.run_a_id, body.run_b_id)
    if not result:
        raise HTTPException(404, "run not found")
    return ok(result)


@router.get("/judge-configs")
def judge_configs():
    return ok(service.judge_configs())

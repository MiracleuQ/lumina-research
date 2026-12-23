"""数据中台 HTTP 路由（docs/API.md §2）。"""
from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from . import service

router = APIRouter(prefix="/api/data", tags=["data"])


def ok(data, msg: str = "ok"):
    return {"code": 0, "data": data, "msg": msg}


class AnnotationIn(BaseModel):
    sample_id: str
    label_type: str
    label: str
    annotator: str = "anonymous"


class DatasetIn(BaseModel):
    name: str = Field(min_length=2)
    description: str = ""


class VersionIn(BaseModel):
    sample_ids: list[str] = Field(min_length=1)
    note: str = ""
    split: str = "eval"


@router.get("/traces")
def traces(limit: int = Query(50, le=200), offset: int = 0):
    return ok(service.list_traces(limit, offset))


@router.get("/traces/{task_id}")
def trace_detail(task_id: str):
    detail = service.get_trace_detail(task_id)
    if not detail:
        raise HTTPException(404, "trace not found")
    return ok(detail)


@router.get("/sources")
def sources():
    return ok(service.list_sources())


@router.get("/claims/{claim_id}")
def claim(claim_id: str):
    row = service.claim_detail(claim_id)
    if not row:
        raise HTTPException(404, "claim not found")
    return ok(row)


@router.post("/annotations")
def annotate(body: AnnotationIn):
    return ok(service.submit_annotation(body.sample_id, body.label_type, body.label, body.annotator))


@router.get("/annotations")
def annotations():
    return ok(service.list_annotations())


@router.get("/annotations/stats")
def annotation_stats():
    return ok(service.annotation_stats())


@router.get("/datasets")
def datasets():
    return ok(service.list_datasets())


@router.post("/datasets")
def create_dataset(body: DatasetIn):
    return ok(service.create_dataset(body.name, body.description))


@router.get("/datasets/{ds_id}/versions")
def versions(ds_id: str):
    return ok(service.list_versions(ds_id))


@router.get("/datasets/{ds_id}/versions/{version}/samples")
def version_samples(ds_id: str, version: int):
    result = service.version_samples(ds_id, version)
    if not result:
        raise HTTPException(404, "version not found")
    return ok(result)


@router.post("/datasets/{ds_id}/versions")
def create_version(ds_id: str, body: VersionIn):
    try:
        return ok(service.create_version(ds_id, body.sample_ids, body.note, body.split))
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc


@router.get("/bad-cases")
def bad_cases():
    return ok(service.list_bad_cases())


class SnapshotIn(BaseModel):
    evidence_id: str


@router.post("/snapshots")
def create_snapshot(body: SnapshotIn):
    try:
        return ok(service.create_snapshot(body.evidence_id))
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc


@router.get("/snapshots")
def snapshots():
    return ok(service.list_snapshots())


@router.get("/snapshots/{snapshot_id}/verify")
def verify_snapshot(snapshot_id: str):
    try:
        return ok(service.verify_snapshot(snapshot_id))
    except ValueError as exc:
        raise HTTPException(404, str(exc)) from exc

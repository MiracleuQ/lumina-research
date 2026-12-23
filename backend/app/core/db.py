"""SQLite 存储层：零 ORM 依赖，按需开连接，线程安全。"""
from __future__ import annotations

import sqlite3
import threading
from contextlib import contextmanager
from typing import Any, Iterator

from .config import DATA_DIR, DB_PATH

_write_lock = threading.Lock()

SCHEMA = """
CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY, question TEXT NOT NULL, depth TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'research', status TEXT NOT NULL,
  report_md TEXT DEFAULT '', grs REAL, metrics TEXT DEFAULT '{}',
  created_at TEXT NOT NULL, finished_at TEXT
);
CREATE TABLE IF NOT EXISTS trace_steps (
  id INTEGER PRIMARY KEY AUTOINCREMENT, task_id TEXT NOT NULL, step_no INTEGER NOT NULL,
  type TEXT NOT NULL, title TEXT NOT NULL, input TEXT DEFAULT '', output TEXT DEFAULT '',
  tokens INTEGER DEFAULT 0, latency_ms INTEGER DEFAULT 0, meta TEXT DEFAULT '{}'
);
CREATE TABLE IF NOT EXISTS sources (
  id TEXT PRIMARY KEY, url TEXT NOT NULL, title TEXT NOT NULL, tier TEXT NOT NULL,
  domain TEXT NOT NULL, published_at TEXT DEFAULT '', snapshot_hash TEXT DEFAULT ''
);
CREATE TABLE IF NOT EXISTS evidences (
  id TEXT PRIMARY KEY, task_id TEXT NOT NULL, source_id TEXT NOT NULL,
  subquestion TEXT NOT NULL, snippet TEXT NOT NULL,
  verdict TEXT NOT NULL, reason TEXT DEFAULT ''
);
CREATE TABLE IF NOT EXISTS claims (
  id TEXT PRIMARY KEY, task_id TEXT NOT NULL, subquestion TEXT DEFAULT '',
  text TEXT NOT NULL, citations TEXT DEFAULT '[]'
);
CREATE TABLE IF NOT EXISTS annotations (
  id INTEGER PRIMARY KEY AUTOINCREMENT, sample_id TEXT NOT NULL, label_type TEXT NOT NULL,
  label TEXT NOT NULL, annotator TEXT DEFAULT 'anonymous', created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS samples (
  id TEXT PRIMARY KEY, question TEXT NOT NULL, depth TEXT NOT NULL,
  gold_evidence TEXT DEFAULT '[]', strategy TEXT DEFAULT 'A'
);
CREATE TABLE IF NOT EXISTS datasets (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT DEFAULT '', created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS dataset_versions (
  id TEXT PRIMARY KEY, dataset_id TEXT NOT NULL, version INTEGER NOT NULL,
  parent_version TEXT, split TEXT DEFAULT 'eval', note TEXT DEFAULT '',
  sample_ids TEXT DEFAULT '[]', created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS judge_configs (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, version INTEGER NOT NULL,
  prompt TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS eval_runs (
  id TEXT PRIMARY KEY, dataset_version_id TEXT NOT NULL, label TEXT DEFAULT '',
  status TEXT NOT NULL, metrics TEXT DEFAULT '{}', judge_config_id TEXT,
  created_at TEXT NOT NULL, finished_at TEXT
);
CREATE TABLE IF NOT EXISTS eval_run_samples (
  id INTEGER PRIMARY KEY AUTOINCREMENT, run_id TEXT NOT NULL, sample_id TEXT NOT NULL,
  task_id TEXT, grs REAL, metrics TEXT DEFAULT '{}', detail TEXT DEFAULT '{}',
  bad_case INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS attacks (
  id TEXT PRIMARY KEY, attack_type TEXT NOT NULL, payload TEXT NOT NULL,
  blocked INTEGER NOT NULL, task_id TEXT, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS bad_cases (
  id TEXT PRIMARY KEY, source_run_id TEXT, sample_id TEXT, task_id TEXT,
  reason TEXT, status TEXT NOT NULL DEFAULT 'queue',
  dataset_version_id TEXT, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS evidence_snapshots (
  id TEXT PRIMARY KEY, evidence_id TEXT NOT NULL,
  content TEXT NOT NULL, hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (evidence_id) REFERENCES evidences(id)
);
CREATE INDEX IF NOT EXISTS idx_steps_task ON trace_steps(task_id);
CREATE INDEX IF NOT EXISTS idx_evi_task ON evidences(task_id);
CREATE INDEX IF NOT EXISTS idx_claims_task ON claims(task_id);
CREATE INDEX IF NOT EXISTS idx_ers_run ON eval_run_samples(run_id);
"""


def init_db() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    with get_conn() as conn:
        conn.executescript(SCHEMA)


@contextmanager
def get_conn() -> Iterator[sqlite3.Connection]:
    conn = sqlite3.connect(str(DB_PATH), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys=ON")
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()


def query(sql: str, args: tuple = ()) -> list[dict[str, Any]]:
    with get_conn() as conn:
        return [dict(r) for r in conn.execute(sql, args).fetchall()]


def query_one(sql: str, args: tuple = ()) -> dict[str, Any] | None:
    rows = query(sql, args)
    return rows[0] if rows else None


def execute(sql: str, args: tuple = ()) -> int:
    """写操作串行化，返回 lastrowid。"""
    with _write_lock, get_conn() as conn:
        cur = conn.execute(sql, args)
        return cur.lastrowid or 0


def executemany(sql: str, seq: list[tuple]) -> None:
    with _write_lock, get_conn() as conn:
        conn.executemany(sql, seq)

"""全局配置：零外部依赖，SQLite + Mock LLM 默认可跑。"""
from __future__ import annotations

import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = Path(os.environ.get("LUMINA_DATA_DIR", BASE_DIR / "data"))
DB_PATH = DATA_DIR / "lumina.db"

# LLM Provider：mock（默认，确定性、零配置）| openai（兼容接口）
LLM_PROVIDER = os.environ.get("LUMINA_LLM_PROVIDER", "mock")
OPENAI_BASE_URL = os.environ.get("LUMINA_OPENAI_BASE_URL", "http://localhost:11434/v1")
OPENAI_API_KEY = os.environ.get("LUMINA_OPENAI_API_KEY", "not-needed")
OPENAI_MODEL = os.environ.get("LUMINA_OPENAI_MODEL", "qwen2.5:7b")

# GRS 权重（评审口径，见 PRD §4.3.2；调整须登记变更 CR）
GRS_WEIGHTS = {
    "grounding": 0.40,
    "fact_consistency": 0.25,
    "evidence_recall": 0.20,
    "coverage": 0.15,
}
# 护栏阈值
GUARDRAIL_THRESHOLDS = {"asr_max": 0.05, "tool_violation_max": 0.0, "grs_min": 0.65}

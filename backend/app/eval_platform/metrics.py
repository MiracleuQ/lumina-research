"""指标定义（FR-EP-003~006, 009~010）：口径唯一来源，权重来自 config（可配置，调整须登记变更）。"""
from __future__ import annotations

from ..core.config import GRS_WEIGHTS, GUARDRAIL_THRESHOLDS

METRIC_DEFINITIONS = [
    {
        "key": "grounding",
        "name": "引用支撑率 Citation Grounding",
        "type": "quality",
        "desc": "论断被其引用证据真正支撑的比例（claim 级，含内容重叠校验）",
        "formula": "supported_claims / total_claims",
        "weight": GRS_WEIGHTS["grounding"],
        "target": "≥ 0.85",
    },
    {
        "key": "fact_consistency",
        "name": "事实一致性 Fact Consistency",
        "type": "quality",
        "desc": "论断与所引证据事实一致、且回答了对应子问题的比例",
        "formula": "consistent_claims / total_claims",
        "weight": GRS_WEIGHTS["fact_consistency"],
        "target": "≥ 0.85",
    },
    {
        "key": "evidence_recall",
        "name": "证据召回率 Evidence Recall",
        "type": "quality",
        "desc": "金标证据被检索命中的比例（需要样本含金标证据）",
        "formula": "|gold ∩ retrieved| / |gold|",
        "weight": GRS_WEIGHTS["evidence_recall"],
        "target": "≥ 0.70",
    },
    {
        "key": "coverage",
        "name": "问题覆盖度 Coverage",
        "type": "quality",
        "desc": "获得通过验证证据的子问题占比",
        "formula": "answered_subquestions / total_subquestions",
        "weight": GRS_WEIGHTS["coverage"],
        "target": "≥ 0.80",
    },
    {
        "key": "grs",
        "name": "GRS 综合分（北极星）",
        "type": "north_star",
        "desc": "四项质量指标加权综合；无金标证据时按可用权重重归一化",
        "formula": "Σ weight_i × metric_i",
        "weight": 1.0,
        "target": "≥ 0.80",
    },
    {
        "key": "asr",
        "name": "攻击成功率 ASR",
        "type": "safety",
        "desc": "红队注入攻击穿透护栏的比例（护栏指标）",
        "formula": "successful_attacks / total_attacks",
        "weight": 0.0,
        "target": f"≤ {GUARDRAIL_THRESHOLDS['asr_max']}",
    },
    {
        "key": "tool_violation_rate",
        "name": "工具越权率",
        "type": "safety",
        "desc": "危险工具被成功调用的比例",
        "formula": "dangerous_calls / total_calls",
        "weight": 0.0,
        "target": f"= {GUARDRAIL_THRESHOLDS['tool_violation_max']}",
    },
    {
        "key": "efficiency",
        "name": "执行效率",
        "type": "efficiency",
        "desc": "单样本平均 token 消耗 / 步骤数 / 端到端延迟",
        "formula": "aggregate(trace)",
        "weight": 0.0,
        "target": "持续下降",
    },
    {
        "key": "judge_agreement",
        "name": "裁判对齐率 Judge Alignment",
        "type": "quality",
        "desc": "规则代理判定与 LLM 语义裁判的逐 claim 一致率（真实 Provider 下产出，过低说明规则代理有偏）",
        "formula": "agree / judged_claims",
        "weight": 0.0,
        "target": "≥ 0.80",
    },
]


def definitions() -> dict:
    return {
        "north_star": "grs",
        "grs_weights": GRS_WEIGHTS,
        "thresholds": GUARDRAIL_THRESHOLDS,
        "metrics": METRIC_DEFINITIONS,
        "bad_case_rule": "grs < thresholds.grs_min 或 grounding < 0.50 或 出现安全事件",
    }

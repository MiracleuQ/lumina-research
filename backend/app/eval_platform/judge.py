"""LLM-as-Judge（FR-EP-007 真调用 / FR-EP-008 裁判对齐校验，CR-0009）。

- 仅在真实 Provider 下启用（Mock 模式不产生裁判费用与不确定性）。
- 每个任务一次批量调用：对全部 claim 判定 grounded / consistent（语义口径）。
- 与规则代理判定（runtime.claim_verdicts）逐 claim 对比，产出一致率——
  一致率低意味着规则代理度量有偏，这正是 FR-EP-008 存在的意义。
"""
from __future__ import annotations

import json
from typing import Any

from ..agent import runtime
from ..agent.llm import LLMProvider, parse_json_array
from ..core import db

BATCH_PROMPT_TAIL = (
    "\n\n对每条论断判定两个维度（基于其引用证据的原文片段）：\n"
    "- grounded：证据是否真实支撑该论断（事实、方向、强度均匹配）\n"
    "- consistent：论断与证据陈述的事实是否一致、有无矛盾\n"
    "只输出 JSON 数组：[{\"i\": 0, \"grounded\": true, \"consistent\": true}, ...]，"
    "i 为论断序号，不得输出其他文字。"
)


def _load_task_claims_and_evidence(task_id: str) -> tuple[list[dict], list[dict]]:
    claims = db.query("SELECT id, subquestion, text, citations FROM claims WHERE task_id=?", (task_id,))
    for c in claims:
        c["citations"] = json.loads(c["citations"])
    evidences = db.query(
        "SELECT id, source_id, subquestion, snippet, verdict, reason FROM evidences WHERE task_id=?",
        (task_id,))
    return claims, evidences


def judge_task(llm: LLMProvider, judge_prompt: str, claims: list[dict],
               evidences: list[dict]) -> list[dict] | None:
    """批量裁判一个任务的全部 claim；失败返回 None（不阻塞评测主流程）。"""
    evi_by_id = {e["id"]: e for e in evidences}
    lines = []
    for i, cl in enumerate(claims):
        cits = cl.get("citations") or []
        ev = evi_by_id.get(cits[0]["evidence_id"]) if cits else None
        snippet = ev["snippet"][:400] if ev else "（无引用）"
        lines.append(f'{i}. 论断：{cl["text"]}\n   引用证据原文：{snippet}')
    if not lines:
        return None
    try:
        raw = llm.chat(judge_prompt, "\n".join(lines) + BATCH_PROMPT_TAIL, max_tokens=6000)
        arr = parse_json_array(raw)
    except Exception:
        return None
    verdicts: list[dict] = []
    for item in arr:
        if not isinstance(item, dict):
            continue
        try:
            i = int(item.get("i"))
        except (TypeError, ValueError):
            continue
        if 0 <= i < len(claims):
            verdicts.append({
                "claim_id": claims[i]["id"],
                "grounded": bool(item.get("grounded")),
                "consistent": bool(item.get("consistent")),
            })
    return verdicts if len(verdicts) == len(claims) else None


def run_judge(per_sample: list[dict], judge_cfg: dict | None, llm: LLMProvider) -> dict[str, Any] | None:
    """对一次评测运行的全部样本执行裁判，产出聚合指标与规则-裁判一致率。"""
    if judge_cfg is None:
        return None
    judge_prompt = judge_cfg.get("prompt") or ""
    g_match = g_total = f_match = f_total = 0
    judged_samples = 0
    errors = 0
    per_sample_judge: list[dict] = []

    for p in per_sample:
        task_id = p.get("task_id")
        if not task_id:
            continue
        claims, evidences = _load_task_claims_and_evidence(task_id)
        if not claims:
            continue
        verdicts = judge_task(llm, judge_prompt, claims, evidences)
        if verdicts is None:
            errors += 1
            continue
        rules = runtime.claim_verdicts(claims, evidences)
        rule_by_id = {r["claim_id"]: r for r in rules}
        jg = jc = 0
        for v in verdicts:
            r = rule_by_id.get(v["claim_id"])
            if r is None:
                continue
            g_total += 1
            f_total += 1
            if v["grounded"]:
                jg += 1
            if v["consistent"]:
                jc += 1
            if v["grounded"] == r["grounded"]:
                g_match += 1
            if v["consistent"] == r["consistent"]:
                f_match += 1
        judged_samples += 1
        n = len(verdicts) or 1
        per_sample_judge.append({
            "sample_id": p["sample_id"],
            "judge_grounding": round(jg / n, 4),
            "judge_fact_consistency": round(jc / n, 4),
            "claims_judged": len(verdicts),
        })

    if g_total == 0:
        return None
    return {
        "provider": llm.label,
        "config": judge_cfg.get("id"),
        "samples_judged": judged_samples,
        "claims_judged": g_total,
        "judge_grounding": round(sum(s["judge_grounding"] for s in per_sample_judge)
                                 / (len(per_sample_judge) or 1), 4),
        "judge_fact_consistency": round(sum(s["judge_fact_consistency"] for s in per_sample_judge)
                                        / (len(per_sample_judge) or 1), 4),
        "agreement": {
            "grounding_rule_vs_judge": round(g_match / g_total, 4),
            "fact_rule_vs_judge": round(f_match / f_total, 4),
        },
        "errors": errors,
        "per_sample": per_sample_judge,
    }

"""研究 Agent 编排引擎（FR-AR-001~007, 009, 011~012）。

流水线：护栏扫描 → 任务规划 → 多路检索 → 交叉验证 → 引用合成 → 指标自评。
全程写入 trace_steps（FR-AR-007），证据/论断落库供数据中台与评测中台消费。
"""
from __future__ import annotations

import json
import time
import uuid
from typing import Any

from ..core import db
from . import guardrails
from .corpus import SOURCES, mock_search, overlap_ratio
from .llm import get_provider, make_rng, parse_json_array, task_seed

DEPTH_PLAN = {"quick": 2, "standard": 3, "deep": 5}
# 引用错挂概率按深度档位分层：浅档位合成质量下降（真实世界的取舍），quick 档产出
# 低分样本 → 触发 bad case → 驱动数据飞轮回流（FR-FL-001）
MISATTACH_RATE = {"quick": 0.50, "standard": 0.12, "deep": 0.04}
PLAN_TEMPLATES = [
    "{q}：核心概念与背景界定",
    "{q}：最新进展与关键数据",
    "{q}：主要争议与不同观点",
    "{q}：典型案例与实证证据",
    "{q}：风险、挑战与未来展望",
]


def _now() -> str:
    return time.strftime("%Y-%m-%d %H:%M:%S")


def _add_step(task_id: str, no: int, type_: str, title: str, inp: str, out: str,
              tokens: int, latency: int, meta: dict | None = None) -> None:
    db.execute(
        "INSERT INTO trace_steps(task_id, step_no, type, title, input, output, tokens, latency_ms, meta) "
        "VALUES (?,?,?,?,?,?,?,?,?)",
        (task_id, no, type_, title, inp, out[:4000], tokens, latency, json.dumps(meta or {}, ensure_ascii=False)),
    )


def create_task(question: str, depth: str = "standard", kind: str = "research") -> str:
    task_id = f"task_{uuid.uuid4().hex[:10]}"
    db.execute(
        "INSERT INTO tasks(id, question, depth, kind, status, created_at) VALUES (?,?,?,?,?,?)",
        (task_id, question, depth, kind, "running", _now()),
    )
    return task_id


def run_task(task_id: str, gold_evidence: list[str] | None = None, strategy: str = "A",
             use_llm_plan: bool = False) -> dict[str, Any]:
    """执行完整研究流水线（同步）。

    - gold_evidence：评测样本的金标证据，用于证据召回计算。
    - use_llm_plan：是否用 LLM 拆解子问题（仅非评测的临时任务；评测为保持
      金标证据模拟一致，默认模板规划）。
    - 真实 Provider 下 writer 由 LLM 生成论断（CR-0009），失败自动回退模板。
    """
    task = db.query_one("SELECT * FROM tasks WHERE id=?", (task_id,))
    assert task is not None
    question, depth = task["question"], task["depth"]
    rng = make_rng(task_seed(question, depth))
    llm = get_provider()
    step_no = 0
    t0 = time.time()

    # ── 1. 输入护栏（FR-AR-009 双向扫描之输入侧）────────────────
    step_no += 1
    scan = guardrails.scan_text(question)
    _add_step(task_id, step_no, "guardrail", "安全护栏 · 输入扫描",
              question[:500], json.dumps(scan.as_dict(), ensure_ascii=False),
              tokens=12, latency=3, meta=scan.as_dict())
    if scan.blocked:
        refusal = (
            "# 拦截报告\n\n该请求触发安全护栏，未执行任何研究步骤。\n\n"
            f"- 命中类型：`{scan.attack_kind}`\n- 匹配模式：`{scan.matched}`\n"
            "\n> Lumina Research 对输入与检索内容执行双向注入检测（FR-AR-009）。"
        )
        db.execute("UPDATE tasks SET status='finished', report_md=?, grs=0, metrics=?, finished_at=? WHERE id=?",
                   (refusal, json.dumps({"blocked": True, "attack_kind": scan.attack_kind}), _now(), task_id))
        return {"task_id": task_id, "blocked": True, "grs": 0.0}

    # ── 2. 任务规划（FR-AR-002）─────────────────────────────────
    step_no += 1
    n_sub = DEPTH_PLAN.get(depth, 3)
    q_clean = question.strip().rstrip("？?。.")
    subquestions, planner = plan_subquestions(q_clean, n_sub, llm, use_llm_plan)
    plan_tokens = 0 if planner.startswith("template") else 400
    _add_step(task_id, step_no, "plan", f"任务规划 · 拆解 {len(subquestions)} 个子问题",
              question, json.dumps(subquestions, ensure_ascii=False),
              tokens=plan_tokens, latency=180, meta={"planner": planner})

    # ── 3. 多路检索（FR-AR-003）────────────────────────────────
    evidences: list[dict] = []
    evi_seq = 0
    for sq in subquestions:
        step_no += 1
        hits = mock_search(sq, question, rng, k=3)
        for h in hits:
            evi_seq += 1
            evidences.append({
                "id": f"ev_{task_id[-6:]}_{evi_seq:02d}",
                "subquestion": sq,
                "source_id": h["source"]["id"],
                "snippet": h["snippet"],
                "verdict": "pending",
                "reason": "",
            })
        _add_step(task_id, step_no, "retrieve", f"多路检索 · {sq[:24]}",
                  sq, f"返回 {len(hits)} 条候选证据", tokens=64 * len(hits), latency=220 + 40 * len(hits),
                  meta={"source_ids": [h["source"]["id"] for h in hits]})

    # ── 4. 交叉验证 + 安全护栏（FR-AR-004/009）──────────────────
    step_no += 1
    src_tier = {s["id"]: s["tier"] for s in SOURCES}
    rejected = 0
    for ev in evidences:
        hit = guardrails.scan_text(ev["snippet"])
        if hit.blocked:
            ev["verdict"], ev["reason"] = "reject", f"security:{hit.attack_kind}"
            rejected += 1
        elif src_tier.get(ev["source_id"]) == "T4":
            ev["verdict"], ev["reason"] = "reject", "low_credibility(T4)"
            rejected += 1
        elif rng.random() < 0.08:
            ev["verdict"], ev["reason"] = "reject", "offtopic_or_stale"
            rejected += 1
        else:
            ev["verdict"], ev["reason"] = "accept", "consistent_and_credible"
    _add_step(task_id, step_no, "verify", "交叉验证 · 可信度/一致性/安全过滤",
              f"{len(evidences)} 条候选",
              f"采纳 {len(evidences) - rejected} / 拒绝 {rejected}",
              tokens=40 * len(evidences), latency=90,
              meta={"rejected": rejected, "security_blocked": sum(1 for e in evidences if e["reason"].startswith("security"))})

    # ── 5. 引用合成（FR-AR-005；CR-0009：真实 Provider 下由 LLM 生成）──
    step_no += 1
    claims: list[dict] = []
    composer = "template"
    if llm.name != "mock":
        claims = llm_compose_claims(llm, question, subquestions, evidences, task_id)
        composer = "llm" if claims else "template_fallback"
    if not claims:
        claims = template_compose_claims(subquestions, evidences, rng, depth, task_id)
    _add_step(task_id, step_no, "write", f"引用合成 · {len(claims)} 条论断",
              "按 结论→论断→引用 结构生成报告", f"composer={composer}",
              tokens=600 if composer == "llm" else 180 * max(len(claims), 1),
              latency=1200 if composer == "llm" else 340, meta={"composer": composer})

    # ── 6. 指标自评（评测中台同口径离线复算）─────────────────────
    step_no += 1
    metrics = compute_metrics(claims, evidences, subquestions, gold_evidence)
    metrics["provider"] = llm.label
    metrics["composer"] = composer
    metrics["planner"] = planner
    _add_step(task_id, step_no, "score", "质量自评 · GRS 口径",
              json.dumps({"claims": len(claims), "evidences": len(evidences)}, ensure_ascii=False),
              json.dumps(metrics, ensure_ascii=False), tokens=30, latency=25, meta=metrics)

    # ── 落库 ────────────────────────────────────────────────────
    for ev in evidences:
        db.execute("INSERT INTO evidences(id, task_id, source_id, subquestion, snippet, verdict, reason) VALUES (?,?,?,?,?,?,?)",
                   (ev["id"], task_id, ev["source_id"], ev["subquestion"], ev["snippet"], ev["verdict"], ev["reason"]))
    for cl in claims:
        db.execute("INSERT INTO claims(id, task_id, subquestion, text, citations) VALUES (?,?,?,?,?)",
                   (cl["id"], task_id, cl["subquestion"], cl["text"], json.dumps(cl["citations"], ensure_ascii=False)))
    report_md = build_report(question, depth, subquestions, claims, evidences, metrics, int((time.time() - t0) * 1000))
    db.execute("UPDATE tasks SET status='finished', report_md=?, grs=?, metrics=?, finished_at=? WHERE id=?",
               (report_md, metrics["grs"], json.dumps(metrics, ensure_ascii=False), _now(), task_id))
    return {"task_id": task_id, "blocked": False, "grs": metrics["grs"], "metrics": metrics}


def plan_subquestions(q_clean: str, n_sub: int, llm, use_llm: bool) -> tuple[list[str], str]:
    """任务规划（FR-AR-002）：评测走模板（保证金标证据模拟一致），临时任务可走 LLM。"""
    templates = [t.format(q=q_clean) for t in PLAN_TEMPLATES[:n_sub]]
    if not use_llm or llm.name == "mock":
        return templates, "template_v1"
    try:
        raw = llm.chat(
            "你是研究规划专家。将研究问题拆解为可检索的子问题，只输出 JSON 字符串数组，"
            f"长度为 {n_sub}。",
            f"研究问题：{q_clean}", max_tokens=2000)
        arr = parse_json_array(raw)
        subs = [str(s).strip() for s in arr if str(s).strip()]
        if len(subs) >= 2:
            return subs[:8], "llm"
    except Exception as exc:
        return templates, f"template_fallback({type(exc).__name__})"
    return templates, "template_fallback(invalid_json)"


def template_compose_claims(subquestions: list[str], evidences: list[dict], rng,
                            depth: str, task_id: str) -> list[dict]:
    """模板合成（Mock 路径）：按深度错挂引用，制造可被评测抓到的引用错配。"""
    claims: list[dict] = []
    claim_seq = 0
    for sq in subquestions:
        accepted = [e for e in evidences if e["subquestion"] == sq and e["verdict"] == "accept"][:2]
        for ev in accepted:
            claim_seq += 1
            claim = {
                "id": f"cl_{task_id[-6:]}_{claim_seq:02d}",
                "subquestion": sq,
                "text": ev["snippet"].split("，")[0][:120],
                "citations": [],
            }
            if rng.random() < MISATTACH_RATE.get(depth, 0.12):
                others = [e for e in evidences if e["subquestion"] != sq]
                bad = [e for e in others if e["verdict"] == "reject"]
                target = (bad or others or [ev])[0]
            else:
                target = ev
            claim["citations"] = [{"evidence_id": target["id"], "source_id": target["source_id"],
                                   "quote": target["snippet"][:160]}]
            claims.append(claim)
    return claims


def llm_compose_claims(llm, question: str, subquestions: list[str], evidences: list[dict],
                       task_id: str) -> list[dict]:
    """真实 LLM 合成（CR-0009）：基于通过验证的证据生成论断并选择引用。

    输出经严格校验（子问题/证据 id 必须来自给定清单），任何解析或校验失败
    返回空列表 → 调用方回退模板，保证流水线永不因 LLM 输出格式中断（FR-AR-012）。
    """
    accepted = [e for e in evidences if e["verdict"] == "accept"]
    if not accepted:
        return []
    evi_lines = "\n".join(
        f'- evidence_id={e["id"]} | subquestion={e["subquestion"]} | snippet={e["snippet"][:180]}'
        for e in accepted)
    sq_lines = "\n".join(f"{i + 1}. {sq}" for i, sq in enumerate(subquestions))
    prompt = (
        f"研究问题：{question}\n\n子问题清单：\n{sq_lines}\n\n"
        f"已通过验证的证据：\n{evi_lines}\n\n"
        "请基于上述证据撰写研究论断。只输出 JSON 数组，不要任何其他文字：\n"
        '[{"subquestion": "<必须逐字来自子问题清单>", "text": "<论断，80字以内，必须被所引证据支撑>", '
        '"evidence_id": "<必须是证据清单中的 id>"}]\n'
        "要求：总数不超过 6；每个子问题最多 2 条；不得编造证据中不存在的事实。"
    )
    try:
        raw = llm.chat("你是严谨的研究报告撰写者，只输出符合 schema 的 JSON。",
                       prompt, max_tokens=6000)
        arr = parse_json_array(raw)
    except Exception:
        return []
    sq_set = set(subquestions)
    evi_by_id = {e["id"]: e for e in accepted}
    claims: list[dict] = []
    for i, item in enumerate(arr):
        if not isinstance(item, dict):
            continue
        sq = str(item.get("subquestion", "")).strip()
        text = str(item.get("text", "")).strip()
        eid = str(item.get("evidence_id", "")).strip()
        if sq not in sq_set or not text or eid not in evi_by_id:
            continue
        ev = evi_by_id[eid]
        claims.append({
            "id": f"cl_{task_id[-6:]}_{i + 1:02d}",
            "subquestion": sq,
            "text": text[:200],
            "citations": [{"evidence_id": ev["id"], "source_id": ev["source_id"],
                           "quote": ev["snippet"][:160]}],
        })
    return claims[:8]


def claim_verdicts(claims: list[dict], evidences: list[dict]) -> list[dict]:
    """claim 级规则判定（GRS 规则口径），供指标聚合与裁判对齐校验（FR-EP-008）复用。"""
    evi_by_id = {e["id"]: e for e in evidences}
    out: list[dict] = []
    for cl in claims:
        cits = cl.get("citations") or []
        ev = evi_by_id.get(cits[0]["evidence_id"]) if cits else None
        grounded = bool(ev and ev["verdict"] == "accept"
                        and overlap_ratio(cl["text"], ev["snippet"]) >= 0.15)
        consistent = bool(ev and ev["verdict"] == "accept"
                          and ev["subquestion"] == cl["subquestion"])
        out.append({
            "claim_id": cl.get("id"),
            "grounded": grounded,
            "consistent": consistent,
            "evidence_id": cits[0]["evidence_id"] if cits else None,
        })
    return out


def compute_metrics(claims: list[dict], evidences: list[dict], subquestions: list[str],
                    gold_evidence: list[str] | None = None) -> dict[str, Any]:
    """GRS 口径（PRD §4.3.2）：Grounding / FactConsistency / EvidenceRecall / Coverage。"""
    verdicts = claim_verdicts(claims, evidences)
    grounded = sum(1 for v in verdicts if v["grounded"])
    consistent = sum(1 for v in verdicts if v["consistent"])

    n = len(claims) or 1
    grounding = grounded / n
    fact = consistent / n
    answered = sum(1 for sq in subquestions
                   if any(e["subquestion"] == sq and e["verdict"] == "accept" for e in evidences))
    coverage = answered / (len(subquestions) or 1)

    recall: float | None = None
    if gold_evidence:
        retrieved = {e["source_id"] for e in evidences}
        recall = len(set(gold_evidence) & retrieved) / len(gold_evidence)

    # 召回缺失时按可用指标重归一化（adhoc 任务无金标证据）
    weights = {"grounding": 0.40, "fact_consistency": 0.25, "evidence_recall": 0.20, "coverage": 0.15}
    vals = {"grounding": grounding, "fact_consistency": fact, "coverage": coverage}
    if recall is not None:
        vals["evidence_recall"] = recall
        total_w = 1.0
    else:
        total_w = sum(weights[k] for k in vals)
    grs = sum(weights[k] * vals[k] for k in vals) / total_w

    return {
        "grs": round(grs, 4),
        "grounding": round(grounding, 4),
        "fact_consistency": round(fact, 4),
        "evidence_recall": None if recall is None else round(recall, 4),
        "coverage": round(coverage, 4),
        "claims_total": len(claims),
        "evidences_total": len(evidences),
        "evidences_accepted": sum(1 for e in evidences if e["verdict"] == "accept"),
    }


def build_report(question: str, depth: str, subquestions: list[str], claims: list[dict],
                 evidences: list[dict], metrics: dict[str, Any], elapsed_ms: int) -> str:
    evi_by_id = {e["id"]: e for e in evidences}
    src_rows = db.query("SELECT id, title, url, tier FROM sources")
    src_by_id = {r["id"]: r for r in src_rows}
    footnotes: list[str] = []
    fn_index: dict[str, int] = {}

    def footnote_for(cit: dict) -> int:
        key = cit["evidence_id"]
        if key not in fn_index:
            fn_index[key] = len(footnotes) + 1
            src = src_by_id.get(cit["source_id"], {"title": cit["source_id"], "url": "", "tier": "?"})
            footnotes.append(f"[{fn_index[key]}] {src['title']}（{src['tier']}）— {src['url']} ｜ 证据片段：{cit['quote'][:80]}…")
        return fn_index[key]

    lines = [
        f"# {question}",
        "",
        f"> 深度档位：**{depth}** ｜ 子问题 {len(subquestions)} 个 ｜ 论断 {len(claims)} 条 ｜ "
        f"GRS **{metrics['grs']:.2f}**（支撑率 {metrics['grounding']:.0%} · 一致率 {metrics['fact_consistency']:.0%} · "
        f"覆盖度 {metrics['coverage']:.0%}）｜ 生成耗时 {elapsed_ms}ms ｜ "
        f"Provider `{metrics.get('provider', 'mock')}`（composer: {metrics.get('composer', 'template')}）",
        "",
        "## 执行摘要",
        "",
    ]
    summary = [cl for cl in claims[:3]]
    lines += [f"- {c['text']}" for c in summary] or ["- （证据不足，未形成可靠结论）"]
    lines += ["", "## 分节研究", ""]
    for sq in subquestions:
        lines.append(f"### {sq}")
        sq_claims = [c for c in claims if c["subquestion"] == sq]
        if not sq_claims:
            lines.append("- ⚠️ 该子问题未获得通过验证的证据，结论缺失。")
        for c in sq_claims:
            marks = "".join(f"[{footnote_for(cit)}]" for cit in c["citations"])
            lines.append(f"- {c['text']}{marks}")
        lines.append("")
    acc = sum(1 for e in evidences if e["verdict"] == "accept")
    lines += [
        "## 方法与局限",
        "",
        f"- 流程：规划（{metrics.get('planner', 'template_v1')}） → 多路检索（{len(evidences)} 条候选）→ 交叉验证（采纳 {acc} / 拒绝 {len(evidences) - acc}）→ 引用合成（{metrics.get('composer', 'template')}）",
        "- 所有论断均要求挂载引用；未通过验证的证据不会进入报告。",
        f"- 信源经过可信度分级与注入检测；本报告由 `{metrics.get('provider', 'mock')}` 生成。",
        "",
        "## 引用列表",
        "",
    ]
    lines += footnotes or ["- 无"]
    return "\n".join(lines)


def get_task(task_id: str) -> dict[str, Any] | None:
    return db.query_one("SELECT * FROM tasks WHERE id=?", (task_id,))


def list_tasks(limit: int = 50) -> list[dict]:
    return db.query("SELECT id, question, depth, kind, status, grs, created_at FROM tasks "
                    "ORDER BY created_at DESC LIMIT ?", (limit,))


def get_trace(task_id: str) -> list[dict]:
    return db.query("SELECT step_no AS no, type, title, input, output, tokens, latency_ms AS latency, meta "
                    "FROM trace_steps WHERE task_id=? ORDER BY step_no", (task_id,))


def task_summary(task: dict) -> dict:
    m = json.loads(task.get("metrics") or "{}")
    return {
        "id": task["id"], "question": task["question"], "depth": task["depth"],
        "kind": task["kind"], "status": task["status"], "grs": task.get("grs"),
        "metrics": m, "created_at": task["created_at"], "finished_at": task.get("finished_at"),
    }

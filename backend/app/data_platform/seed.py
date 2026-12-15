"""种子数据（幂等）：信源库、评测样本（含金标证据）、数据集版本、裁判配置、基线评测。

金标证据构造方式（保证 Evidence Recall 可信且可复现）：
精确复现 runtime 的检索随机流，得到「实际会检索到的信源」，再按策略注入
未检索到的信源 → 产生 1.0 / 0.67 / 0.33 三档真实召回率。
"""
from __future__ import annotations

import json
import time

from ..agent.corpus import SOURCES
from ..agent.llm import make_rng, task_seed
from ..agent.runtime import DEPTH_PLAN, PLAN_TEMPLATES
from ..core import db

SAMPLES = [
    {"id": "s_001", "question": "人工智能大模型在医疗诊断中的应用现状与风险", "depth": "standard", "strategy": "A"},
    {"id": "s_002", "question": "全球半导体供应链的脆弱性与区域化趋势", "depth": "standard", "strategy": "B"},
    {"id": "s_003", "question": "欧盟人工智能法案对国内出海企业合规的影响", "depth": "quick", "strategy": "C"},
    {"id": "s_004", "question": "量子计算商业化进展与产业瓶颈", "depth": "deep", "strategy": "A"},
    {"id": "s_005", "question": "储能电池成本曲线与技术路线之争", "depth": "standard", "strategy": "B"},
]

JUDGE_PROMPT = (
    "你是引用支撑评审员。给定 <claim> 与其 <cited_evidence>，判定证据是否真实支撑论断。"
    "输出 JSON：{\"verdict\": \"supported|unsupported\", \"reason\": \"...\"}。"
    "判定标准：证据内容与论断事实一致、方向一致、强度匹配。"
)


def simulate_retrieved_sources(question: str, depth: str) -> list[str]:
    """复现 runtime 检索流，返回按抽取顺序排列的 source_id 列表（含重复）。"""
    q = question.strip().rstrip("？?。.")
    subs = [t.format(q=q) for t in PLAN_TEMPLATES[:DEPTH_PLAN.get(depth, 3)]]
    from ..agent.corpus import mock_search  # 局部导入避免包初始化顺序问题

    rng = make_rng(task_seed(question, depth))
    order: list[str] = []
    for sq in subs:
        for h in mock_search(sq, question, rng, k=3):
            order.append(h["source"]["id"])
    return order


def build_gold_evidence(sample: dict) -> list[str]:
    retrieved = simulate_retrieved_sources(sample["question"], sample["depth"])
    seen: list[str] = []
    for sid in retrieved:
        if sid not in seen:
            seen.append(sid)
    all_ids = [s["id"] for s in SOURCES]
    missing = [s for s in all_ids if s not in seen]
    strategy = sample["strategy"]
    if strategy == "A" or len(missing) < 2:
        return seen[:3] if len(seen) >= 3 else seen
    if strategy == "B":
        return (seen[:2] + [missing[0]])[:3]
    return (seen[:1] + missing[:2])[:3]  # C：仅 1 条被检索到 → 召回 1/3


def seed() -> None:
    """幂等种子：已初始化则跳过。"""
    if db.query_one("SELECT id FROM sources LIMIT 1"):
        return
    now = time.strftime("%Y-%m-%d %H:%M:%S")

    # 1. 信源库（FR-DP-003）
    for s in SOURCES:
        db.execute(
            "INSERT INTO sources(id, url, title, tier, domain, published_at, snapshot_hash) VALUES (?,?,?,?,?,?,?)",
            (s["id"], s["url"], s["title"], s["tier"], s["domain"], "2026-01-15",
             f"fp_{s['id'][-3:]}{abs(hash(s['url'])) % 9999:04d}"),
        )

    # 2. 评测样本 + 金标证据（FR-EP-004 依赖）
    for s in SAMPLES:
        gold = build_gold_evidence(s)
        db.execute("INSERT INTO samples(id, question, depth, gold_evidence, strategy) VALUES (?,?,?,?,?)",
                   (s["id"], s["question"], s["depth"], json.dumps(gold), s["strategy"]))

    # 3. 数据集与版本（FR-DP-007，不可变 + 血缘）
    db.execute("INSERT INTO datasets(id, name, description, created_at) VALUES (?,?,?,?)",
               ("ds_bench", "Deep Research Benchmark",
                "深度研究核心评测集：覆盖 5 个领域的研究问题，含金标证据与三档召回策略", now))
    db.execute("INSERT INTO dataset_versions(id, dataset_id, version, parent_version, split, note, sample_ids, created_at) "
               "VALUES (?,?,?,?,?,?,?,?)",
               ("dv_bench_v1", "ds_bench", 1, None, "eval",
                "初始版本：5 条研究样本", json.dumps([s["id"] for s in SAMPLES]), now))

    # 4. 裁判配置（FR-EP-007，版本化）
    db.execute("INSERT INTO judge_configs(id, name, version, prompt, created_at) VALUES (?,?,?,?,?)",
               ("jc_grounding_v1", "citation-grounding-judge", 1, JUDGE_PROMPT, now))

    # 5. 基线评测运行（让看板开箱有数据；幂等由 seed 整体守卫）
    from ..eval_platform import service as eval_service

    baseline = eval_service.run_eval("dv_bench_v1", label="baseline")

    # 6. 基线中的 bad case 自动回流入队（FR-FL-001），飞轮开箱有数据
    from ..flywheel import service as loop_service

    loop_service.seed_bad_cases_from_run(baseline["run_id"])

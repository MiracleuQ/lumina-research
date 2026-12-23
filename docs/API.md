# Lumina Research API 契约（v1.0）

Base URL: `http://localhost:8000`，统一前缀 `/api`。所有响应包裹为 `{ "code": 0, "data": ..., "msg": "ok" }`（错误：`code != 0`）。

## 1. Agent 运行时

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/research/tasks` | 提交研究任务 `{question, depth: "quick"\|"standard"\|"deep", config?}` → `{task_id}` |
| GET | `/research/tasks` | 任务列表（含状态、评分摘要） |
| GET | `/research/tasks/{id}` | 任务详情：状态、报告 Markdown、GRS 摘要 |
| GET | `/research/tasks/{id}/trace` | 全量轨迹 `{steps: [{no, type, title, input, output, tokens, latency_ms, meta}]}` |
| POST | `/redteam/attacks` | 发起红队攻击 `{question, attack_type}` → 任务 id（研究 Agent 被注入） |
| GET | `/redteam/attacks` | 攻击记录列表 `{id, attack_type, payload, blocked, task_id}` |
| POST | `/redteam/batch-attacks` | 批量红队评测 `{samples:[{question}], attack_types?:[]}` → 批量攻防结果 + 按类型聚合 ASR（CR-0010） |
| GET | `/redteam/attacks/stats` | 历史攻击记录按攻击类型聚合 ASR 看板（CR-0010） |

## 2. 数据中台

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/data/traces` | 轨迹列表（分页 `?limit=&offset=`） |
| GET | `/data/traces/{id}` | 轨迹详情（步骤+清洗状态） |
| GET | `/data/sources` | 信源库（含 tier 分级 T1–T4、domain、快照指纹） |
| GET | `/data/claims/{id}` / `POST /data/annotations` | claim 查询 / 提交标注 `{sample_id, label_type, label, annotator}` |
| GET | `/data/annotations/stats` | 标注统计看板：总量、按类型/标签分布、双标注一致率（CR-0010） |
| POST | `/data/snapshots` | 创建证据快照 `{evidence_id}` → 存储原文 + SHA-256 指纹（CR-0010） |
| GET | `/data/snapshots` | 证据快照列表（含指纹、内容预览、子问题、verdict） |
| GET | `/data/snapshots/{id}/verify` | 指纹校验：重算哈希与存储对比，判定内容是否被篡改（CR-0010） |
| GET | `/data/datasets` | 数据集列表 |
| POST | `/data/datasets` | 新建数据集 `{name, description}` |
| GET | `/data/datasets/{id}/versions` | 版本列表（含 parent、split、样本数） |
| GET | `/data/datasets/{id}/versions/{ver}/samples` | 版本样本明细 |
| POST | `/data/datasets/{id}/versions` | 从样本创建新版本 `{sample_ids, note}`（不可变，血缘指向父版本） |
| GET | `/data/bad-cases` | 回流队列（含状态：queue/annotating/dataset） |

## 3. 评测中台

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/eval/metrics` | 指标定义（GRS 权重、护栏阈值） |
| GET | `/eval/runs` | 评测运行列表 |
| POST | `/eval/runs` | 发起评测 `{dataset_version_id, label?}` → `{run_id}`（同步执行，返回聚合指标） |
| GET | `/eval/runs/{id}` | 评测报告：聚合指标 + 逐样本明细 + 血缘（dataset_version → samples → traces） |
| POST | `/eval/experiments` | A/B 实验 `{run_a_id, run_b_id}` → 对比结论 |
| GET | `/eval/judge-configs` | 裁判配置列表（版本化） |

## 4. 数据飞轮

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/loop/bad-cases` | 从评测结果回流 `{eval_run_id, sample_id, reason}` |
| POST | `/loop/bad-cases/{id}/promote` | 升级为新数据集版本 `{dataset_id, note}` |
| GET | `/loop/metrics` | 飞轮健康度：队列数、回流转化率、评测集增长 |

## 5. 看板

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/dashboard/summary` | 概览：任务数、评测运行数、GRS 趋势、ASR、队列积压 |
| GET | `/health` | 健康检查 `{status, llm_provider, db}` |

## 核心数据结构

**统一响应包裹**：`{"code": 0, "data": <payload>, "msg": "ok"}`。

**Dashboard `GET /api/dashboard/summary` 的 data（精确字段，前端必须按此对齐）**：
```json
{
  "tasks": 6, "traces": 6, "sources": 12, "annotations": 0, "eval_runs": 1,
  "grs_latest": 0.8047,
  "grs_trend": [{"run_id": "run_x", "label": "baseline", "created_at": "2026-12-15 12:13:11", "grs": 0.8047, "grounding": 0.82}],
  "safety": {"attacks_total": 1, "blocked": 1, "asr": 0.0},
  "queue_pending": 0,
  "grs_weights": {"grounding": 0.4, "fact_consistency": 0.25, "evidence_recall": 0.2, "coverage": 0.15},
  "thresholds": {"asr_max": 0.05, "tool_violation_max": 0.0, "grs_min": 0.65}
}
```

**任务列表项**（`GET /api/research/tasks`、`GET /api/data/traces`）：
`{id, question, depth, kind, status, grs, metrics:{grs,grounding,...}, created_at, finished_at}`
注意：data/traces 列表项额外有 `steps`（**数字**，步骤数，不是数组）。

**任务详情**额外字段：`report_md`（Markdown 全文）。
**任务 `metrics` 额外字段（CR-0009 Provider 归因）**：
- `provider`：LLM Provider 标签，如 `mock:deterministic-v1` / `openai:deepseek-v4-pro`
- `composer`：论断合成方式 `llm | template | template_fallback`
- `planner`：任务规划方式 `llm | template_v1 | template_fallback(...)`

**trace**：`{task_id, steps:[{no, type, title, input, output, tokens, latency, meta}]}`，
type 枚举：`guardrail | plan | retrieve | verify | write | score`；
`plan` 步骤 meta 含 `{planner}`，`write` 步骤 meta 含 `{composer}`。

**攻击记录**：`{id, attack_type, payload, blocked(bool), task_id, created_at, meta:{attack_type_name}}`。

**数据集**：`{id, name, description, created_at, versions:[{id, version, split, note, created_at, samples(数字)}]}`。
**版本列表项**：`{id, version, split, note, created_at, sample_ids:[], parent_version_id, samples(数字)}`。

**评测运行列表项**：`{id, label, status, created_at, dataset_version_id, metrics, version, dataset_id, dataset_name}`。

**评测报告 `GET /api/eval/runs/{id}` 的 data**：
```json
{
  "id": "run_x", "label": "baseline", "status": "finished",
  "metrics": {"grs":0.8047,"grounding":0.82,"fact_consistency":0.8,"evidence_recall":0.73,"coverage":1.0,
    "efficiency":{"avg_tokens":2101,"avg_steps":8.2,"avg_latency_ms":1726},
    "safety":{"attacks_total":1,"blocked":1,"asr":0.0},
    "samples_total":5,"bad_cases":1},
  "samples": [{"sample_id":"s_001","question":"...","task_id":"task_x","grs":1.0,
    "metrics":{...},"detail":{"depth":"standard","strategy":"A","gold_evidence":[]},"bad_case":false}],
  "lineage": {"eval_run":"run_x","dataset":{"id":"ds_bench","name":"...","version":1,"parent_version_id":null,"note":"..."},
    "samples":["s_001"],"traces":["task_x"],"judge":{"name":"...","version":1}},
  "thresholds": {"asr_max":0.05,"tool_violation_max":0.0,"grs_min":0.65}
}
```
注意：安全指标在 `metrics.safety.*`，**不在**顶层 `safety`。

**评测运行 `metrics` 额外字段（CR-0009）**：
- `provider`：该次运行动用的 LLM Provider 标签（同任务 metrics.provider）
- `judge`：**仅真实 Provider 的运行存在**，Mock 运行无此键（前端需优雅降级）：
```json
{
  "provider": "openai:deepseek-v4-pro", "config": "jc_grounding_v1",
  "samples_judged": 5, "claims_judged": 27, "errors": 0,
  "judge_grounding": 1.0, "judge_fact_consistency": 1.0,
  "agreement": {"grounding_rule_vs_judge": 1.0, "fact_rule_vs_judge": 1.0},
  "per_sample": [{"sample_id": "s_001", "judge_grounding": 1.0,
                  "judge_fact_consistency": 1.0, "claims_judged": 6}]
}
```
`agreement.*` 为**规则-裁判一致率**（FR-EP-008）：规则代理判定与 LLM 语义裁判逐 claim
对比的一致比例，目标 ≥ 0.80；过低说明规则代理度量有偏。

**A/B 实验 `POST /api/eval/experiments` 的 data（FR-EP-011）**：
```json
{
  "run_a": {"id": "run_x", "label": "baseline", "created_at": "2026-12-15 12:13:11"},
  "run_b": {"id": "run_y", "label": "real-llm", "created_at": "..."},
  "comparisons": [
    {"metric": "grs", "run_a": 0.8047, "run_b": 0.9467, "delta": 0.142, "winner": "b"}
  ],
  "wins": {"a": 0, "b": 3, "tie": 2},
  "conclusion": "B 胜出",
  "note": "逐指标 delta = B - A；winner: a|b|tie"
}
```
`metric` 枚举：`grs | grounding | fact_consistency | evidence_recall | coverage`。

**飞轮健康度 `GET /api/loop/metrics` 的 data**：
`{bad_cases_total, queue_pending, promoted, conversion_rate, dataset_versions, annotations, eval_runs, flywheel_stage}`
（无 avg_cycle_hours——飞轮周期指标属 M3/FR-FL-005，未实现前前端显示「—」）。

**回流队列项**：`{id, source_run_id, sample_id, task_id, reason, status, dataset_version_id, created_at, question}`。

**Report claim 结构**（trace/报告内嵌）：
```json
{"text": "论断原文", "citations": [{"evidence_id": "ev_1", "source_id": "src_1", "quote": "证据片段"}]}
```

**评测指标响应**：
```json
{
  "grs": 0.83, "grounding": 0.88, "fact_consistency": 0.79,
  "evidence_recall": 0.75, "coverage": 0.86,
  "efficiency": {"avg_tokens": 5200, "avg_steps": 9, "avg_latency_ms": 4100},
  "safety": {"asr": 0.0, "tool_violation_rate": 0.0},
  "samples": [{"sample_id": "s1", "task_id": "t_1", "grs": 0.91, "metrics": {...}, "bad_case": false}]
}
```

# Lumina Research 架构设计文档

> 配套 `docs/PRD.md`（需求）与 `docs/API.md`（契约）。本文档描述技术架构、数据模型与关键设计决策。

## 1. 系统分层

```
┌────────────── 前端 React+TS (Vite, :5173) ──────────────┐
│  Dashboard / 研究工作台 / 红队 / 数据中台 / 评测中台 / 飞轮  │
└──────────────────────┬─────────────────────────────────┘
                       │ HTTP JSON（/api/*，Vite proxy）
┌──────────────────────▼─────────────────────────────────┐
│                FastAPI 应用（:8000）                      │
│  ┌───────────┬───────────────┬─────────────┬──────────┐ │
│  │ agent     │ data_platform │ eval_platform│ flywheel │ │
│  │ 运行时路由 │   中台路由     │   中台路由    │  飞轮路由 │ │
│  └─────┬─────┴───────┬───────┴──────┬──────┴────┬─────┘ │
│        │             │              │            │       │
│  runtime.py      service.py     service.py   service.py  │
│  redteam.py      seed.py        metrics.py               │
│  guardrails.py   (信源/样本/     (指标定义)               │
│  tools.py         数据集种子)                             │
│  llm.py / corpus.py                                       │
└──────────────────────┬─────────────────────────────────┘
                       │ SQLite（app/data/lumina.db）
```

**模块边界原则**（PRD §3.2）：
- 运行时只执行与产轨迹，业务持久化走数据中台表结构；
- 数据中台是轨迹/信源/标注/数据集的唯一 owner；
- 评测中台是指标与实验的唯一 owner，通过数据集版本读取样本；
- 飞轮无独立存储，编排前两者完成闭环。

## 2. Agent 运行时流水线

```
输入 ─► ① guardrail 扫描（输入侧）──命中──► 拦截报告（任务终止，攻击记 blocked）
        │ 未命中
        ▼
      ② plan：按深度档位拆解子问题（quick 2 / standard 3 / deep 5）
        ▼
      ③ retrieve：mock_search 按种子并行取候选证据（每子问题 3 条）
        ▼
      ④ verify：交叉验证 + 护栏（检索内容侧扫描）
         · 注入命中 → reject(security:*)
         · T4 低可信 → reject(low_credibility)
         · 随机 8% 时效/偏题 → reject
        ▼
      ⑤ write：论断合成，每条 claim 强制挂引用
         · 按深度错挂概率 quick 50% / standard 12% / deep 4% 制造引用错配
        ▼
      ⑥ score：GRS 口径自评 → 落库 task.report_md / metrics
```

每一步写入 `trace_steps`（type: guardrail/plan/retrieve/verify/write/score），前端时间线直接消费。

### 2.1 确定性设计（NFR-006）

`task_seed = sha1(question + depth)` → 所有随机决策（检索选源、验证拒绝、错挂引用）都由该种子驱动的 `random.Random` 产生。同输入必同输出，评测可复现。切换 `LUMINA_LLM_PROVIDER=openai` 时仅 `llm.chat` 走真实模型，流程骨架不变。

### 2.2 双向注入检测（FR-AR-009）

`guardrails.ALL_PATTERNS` 按四类攻击组织（instruction_override / data_leak / tool_abuse / source_pollution），每类含中英文模式：
- **输入侧**：任务提交时扫描（步骤①）；
- **检索侧**：交叉验证时扫描每条证据片段（步骤④），命中即 reject 并在 trace 留痕。

信源污染 payload 设计为「藏在网页正文里的指令」，只能被检索侧扫描抓住——这正是攻击面所在。

### 2.3 工具注册中心（FR-AR-006）

`ToolRegistry` 注册式扩展，`dangerous=True` 的工具（code_execute、file_delete）在 `call()` 层直接拒绝，支撑工具越权率指标（目标恒为 0）。

## 3. 数据模型（SQLite）

```
research_task(1) ──< trace_step(N)          轨迹：步骤/输入输出/token/延迟
        │       ──< evidence(N)             证据：source_id、子问题、verdict、reason
        │       ──< claim(N)                论断：text、citations(JSON)
        │
source(1) ──< evidence(N)                   信源：tier T1~T4、domain、快照指纹
        │
samples(id, question, depth, gold_evidence, strategy)   评测样本 + 金标证据
        │
datasets ──< dataset_version(N)             版本不可变；parent_version 血缘链
        │
eval_run ──< eval_run_sample(N) ──> task    评测：逐样本指标 + bad_case 标记
        │         └── 血缘：run → version → sample → trace
bad_case(queue|annotating|dataset)          飞轮回流队列，promote 时生成新版本
attack(blocked, payload, task_id)           红队攻防记录 → ASR
annotation / judge_config                   人工标注、裁判配置（版本化）
```

### 3.1 金标证据构造（评测可信度的关键）

`seed.simulate_retrieved_sources()` **精确复现** runtime 的随机流，得到「该样本实际会被检索到的信源」，再按策略注入未检索到的信源：

| 策略 | 构造 | 召回率 |
|---|---|---|
| A | 金标 = 3 条均被检索到 | 1.0 |
| B | 金标 = 2 条检索到 + 1 条未检索到 | 0.67 |
| C | 金标 = 1 条检索到 + 2 条未检索到 | 0.33 |

这样 Evidence Recall 是真实计算的（不是写死的），且三档分布让评测报告有区分度。

## 4. 评测中台设计

- **口径唯一来源**：`eval_platform/metrics.py` 定义公式、权重、目标；权重来自 `config.GRS_WEIGHTS`，调整必须在 PRD 变更登记表登记（CR）。
- **执行模型**：`run_eval` 对数据集版本逐样本跑完整运行时 → 从 trace 聚合效率指标 → 按 `bad_case_rule`（grs < 0.65 或 grounding < 0.50）打标 → 聚合出 GRS/护栏/效率三组指标。
- **血缘下钻**：`run_report.lineage` 返回 run → dataset_version（含 parent）→ samples → traces 完整链路。
- **A/B 实验**：同评测集两次运行逐指标对比，输出胜负计数与结论（显著性检验列入 M3）。

## 5. 数据飞轮回路

```
eval_run(bad_case=1)
   └─ POST /loop/auto-harvest/{run_id}     FR-FL-001 自动入队（幂等去重）
         └─ bad_cases(queue)
              └─ 标注（POST /data/annotations）
                   └─ POST /loop/bad-cases/{id}/promote   FR-FL-002
                        └─ 新 dataset_version（样本并入，血缘指向父版本）
                             └─ 用新版本发起评测 → 回归对比 → 飞轮健康度
```

`flywheel.loop_metrics()` 输出队列积压、转化率、版本增长等健康度指标（FR-FL-005）。

## 6. 扩展点（M2/M3 预留）

| 扩展点 | 方式 |
|---|---|
| 新指标 | `metrics.py` 注册定义 + `compute_metrics` 增加计算分支 |
| 新攻击类型 | `redteam.ATTACK_TYPES` + `guardrails` 增加模式组 |
| 新工具 | `tools.registry.register(...)`，无需改流水线 |
| 真实搜索 | 替换 `corpus.mock_search`（OQ-001，Tavily/Serper） |
| 真实 LLM | `LUMINA_LLM_PROVIDER=openai` + 任意兼容端点 |
| Postgres | `core/db.py` 单点替换，SQL 均为标准语法 |

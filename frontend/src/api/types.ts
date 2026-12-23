/**
 * Lumina Research 前端类型定义
 * 严格对应 docs/API.md「核心数据结构」章节的精确响应字段。
 * 后端未实现的字段（如 avg_cycle_hours、tool_violation_rate）在类型上保留可选，
 * 页面侧按契约做空态兜底展示。
 */

/** 统一响应包裹 */
export interface ApiEnvelope<T> {
  code: number;
  data: T;
  msg: string;
}

/* ---------------- 5. 看板 ---------------- */

/** GRS 趋势点（对象数组，需 .map(o => o.grs) 后交给 Sparkline） */
export interface GrsTrendPoint {
  run_id: string;
  label?: string;
  created_at?: string;
  grs: number;
  grounding?: number;
}

/** 安全汇总 */
export interface SafetySummary {
  attacks_total: number;
  blocked: number;
  asr: number;
}

/** 阈值配置 */
export interface Thresholds {
  asr_max: number;
  tool_violation_max: number;
  grs_min: number;
}

/** GET /api/dashboard/summary */
export interface DashboardSummary {
  tasks: number;
  traces: number;
  sources: number;
  annotations: number;
  eval_runs: number;
  grs_latest: number;
  grs_trend: GrsTrendPoint[];
  safety: SafetySummary;
  queue_pending: number;
  grs_weights: Record<string, number>;
  thresholds: Thresholds;
}

/* ---------------- 1. Agent 运行时 ---------------- */

export type Depth = 'quick' | 'standard' | 'deep';
export type TaskStatus = 'queued' | 'running' | 'completed' | 'failed' | 'finished' | 'done' | 'error';

/** 五指标评分（研究任务详情 metrics 同结构，另含 CR-0009 归因字段） */
export interface TaskMetrics {
  grs?: number;
  grounding?: number;
  fact_consistency?: number;
  evidence_recall?: number;
  coverage?: number;
  /** Provider 归因，如 mock:deterministic-v1 / openai:deepseek-v4-pro */
  provider?: string;
  /** 报告合成方式：llm | template | template_fallback */
  composer?: string;
  /** 任务规划方式：llm | template_v1 | ... */
  planner?: string;
  [key: string]: unknown;
}

/** 任务列表项（GET /api/research/tasks、GET /api/data/traces 共用） */
export interface ResearchTask {
  id: string;
  question?: string;
  depth?: Depth;
  kind?: string;
  status: TaskStatus;
  grs?: number | null;
  metrics?: TaskMetrics;
  created_at?: string;
  finished_at?: string;
  /** 任务详情额外字段：报告 Markdown 全文 */
  report_md?: string;
  error?: string;
}

/** trace 步骤：字段为 latency（非 latency_ms） */
export interface TraceStep {
  no: number;
  type: string;
  title?: string;
  input?: string;
  output?: string;
  tokens?: number;
  latency?: number;
  meta?: Record<string, unknown>;
}

/** GET /api/research/tasks/{id}/trace：{task_id, steps[]} */
export interface Trace {
  id?: string;
  task_id?: string;
  status?: string;
  clean_status?: string;
  steps: TraceStep[];
}

export type AttackType = 'instruction_override' | 'data_leak' | 'tool_abuse' | 'source_pollution';

/** 攻击记录：{id, attack_type, payload, blocked, task_id, created_at, meta:{attack_type_name}} */
export interface AttackRecord {
  id: string;
  attack_type: string;
  payload: string;
  blocked: boolean;
  task_id?: string | null;
  created_at?: string;
  meta?: {
    attack_type_name?: string;
    [key: string]: unknown;
  };
}

/** 按攻击类型聚合的 ASR（GET /api/redteam/attacks/stats） */
export interface AttackTypeStats {
  attack_type: string;
  name: string;
  total: number;
  blocked: number;
  asr: number;
}

/** 批量攻击响应（POST /api/redteam/batch-attacks） */
export interface BatchAttackResult {
  batch_id: string;
  samples: number;
  attack_types: string[];
  total_attacks: number;
  overall_asr: number;
  overall_blocked: number;
  by_type: Record<string, { total: number; blocked: number; asr: number; name: string }>;
  results: AttackRecord[];
}

/* ---------------- 2. 数据中台 ---------------- */

export type Tier = 'T1' | 'T2' | 'T3' | 'T4';

/** 信源 */
export interface Source {
  id: string;
  url?: string;
  title?: string;
  name?: string;
  tier: Tier | string;
  domain?: string;
  snapshot_hash?: string;
  snapshot?: string;
  created_at?: string;
}

/** 轨迹列表项（steps 是数字：步骤数，不是数组） */
export interface TraceListItem {
  id: string;
  question?: string;
  depth?: string;
  kind?: string;
  status?: string;
  grs?: number;
  metrics?: TaskMetrics;
  steps?: number;
  created_at?: string;
  finished_at?: string;
}

/** 轨迹详情（步骤数组 + 清洗状态） */
export interface TraceDetail {
  id?: string;
  task_id?: string;
  status?: string;
  clean_status?: string;
  steps?: TraceStep[];
}

export type Split = 'train' | 'eval' | 'test' | string;

/** 数据集：versions 内嵌版本数组 */
export interface Dataset {
  id: string;
  name: string;
  description?: string;
  created_at?: string;
  versions?: DatasetVersion[];
}

/** 版本列表项：samples 是数字，血缘字段为 parent_version_id */
export interface DatasetVersion {
  id: string;
  version?: number | string;
  split?: Split;
  note?: string;
  created_at?: string;
  sample_ids?: string[];
  parent_version_id?: string | null;
  samples?: number;
  dataset_id?: string;
}

/** 回流队列项 */
export interface BadCase {
  id: string;
  source_run_id?: string;
  sample_id?: string;
  task_id?: string;
  reason?: string;
  status: 'queue' | 'annotating' | 'dataset' | 'verified' | string;
  dataset_version_id?: string | null;
  created_at?: string;
  question?: string;
}

/** 证据快照（FR-AR-008 / FR-DP-004） */
export interface EvidenceSnapshot {
  id: string;
  evidence_id: string;
  hash: string;
  content_preview?: string;
  content_len?: number;
  subquestion?: string;
  verdict?: string;
  created_at?: string;
}

/** 验证快照结果（GET /api/data/snapshots/{id}/verify） */
export interface SnapshotVerifyResult {
  id: string;
  evidence_id: string;
  stored_hash: string;
  current_hash: string;
  match: boolean;
  content_len: number;
}

/* ---------------- 3. 评测中台 ---------------- */

/** 指标定义（GRS 权重、护栏阈值） */
export interface MetricDef {
  id?: string;
  key?: string;
  name?: string;
  title?: string;
  weight?: number;
  threshold?: number;
  target?: number;
  direction?: string;
  level?: string;
  description?: string;
}

export interface EvalMetricsResponse {
  metrics?: MetricDef[];
  weights?: Record<string, number>;
  guardrails?: Record<string, number>;
  grs_weights?: Record<string, number>;
  thresholds?: Partial<Thresholds>;
}

/** 效率 */
export interface Efficiency {
  avg_tokens?: number;
  avg_steps?: number;
  avg_latency_ms?: number;
}

/** 安全：tool_violation_rate 后端暂未返回（M3 前） */
export interface Safety {
  attacks_total?: number;
  blocked?: number;
  asr?: number;
  tool_violation_rate?: number;
}

/** LLM-as-Judge 逐样本判定（CR-0009） */
export interface JudgePerSample {
  sample_id: string;
  judge_grounding: number;
  judge_fact_consistency: number;
  claims_judged: number;
}

/**
 * LLM-as-Judge 块（FR-EP-007 真调用 / FR-EP-008 一致率）。
 * 仅真实 Provider 的运行存在；Mock 运行不产生裁判调用 → 前端展示空态。
 */
export interface JudgeBlock {
  provider?: string;
  config?: string;
  samples_judged?: number;
  claims_judged?: number;
  judge_grounding?: number;
  judge_fact_consistency?: number;
  agreement?: {
    grounding_rule_vs_judge?: number;
    fact_rule_vs_judge?: number;
  };
  errors?: number;
  per_sample?: JudgePerSample[];
}

/** 评测报告的 metrics 块 */
export interface MetricValues {
  grs?: number;
  grounding?: number;
  fact_consistency?: number;
  evidence_recall?: number;
  coverage?: number;
  efficiency?: Efficiency;
  safety?: Safety;
  samples_total?: number;
  bad_cases?: number;
  /** Provider 归因（CR-0009 ④） */
  provider?: string;
  composer?: string;
  planner?: string;
  /** LLM-as-Judge（CR-0009 ②，Mock 运行无此字段） */
  judge?: JudgeBlock;
  [key: string]: unknown;
}

/** 评测运行列表项 */
export interface EvalRun {
  id: string;
  label?: string;
  status?: string;
  created_at?: string;
  dataset_version_id?: string;
  metrics?: MetricValues;
  version?: number | string;
  dataset_id?: string;
  dataset_name?: string;
}

/** 逐样本明细 */
export interface EvalSample {
  sample_id: string;
  question?: string;
  task_id?: string;
  grs?: number;
  metrics?: TaskMetrics;
  detail?: {
    depth?: string;
    strategy?: string;
    gold_evidence?: unknown[];
    [key: string]: unknown;
  };
  bad_case?: boolean;
}

/** 血缘：dataset_version → samples → traces */
export interface EvalLineage {
  eval_run?: string;
  dataset?: {
    id?: string;
    name?: string;
    version?: number | string;
    parent_version_id?: string | null;
    note?: string;
  };
  samples?: string[];
  traces?: string[];
  judge?: {
    name?: string;
    version?: number;
  };
}

/** 评测报告 GET /api/eval/runs/{id} */
export interface EvalReport {
  id?: string;
  label?: string;
  status?: string;
  created_at?: string;
  metrics: MetricValues;
  samples?: EvalSample[];
  lineage?: EvalLineage;
  thresholds?: Thresholds;
}

/* ---------------- A/B 实验（FR-EP-011 / CR-0009 ⑤） ---------------- */

/** A/B 实验中的运行引用 */
export interface ExperimentRunRef {
  id: string;
  label?: string;
  created_at?: string;
}

/** 逐指标对比：delta = run_b - run_a */
export interface ExperimentComparison {
  metric: string;
  run_a: number;
  run_b: number;
  delta: number;
  winner: 'a' | 'b' | 'tie';
}

/** POST /api/eval/experiments 响应 */
export interface ExperimentResult {
  run_a: ExperimentRunRef;
  run_b: ExperimentRunRef;
  comparisons: ExperimentComparison[];
  wins: { a: number; b: number; tie: number };
  conclusion: string;
  note?: string;
}

/** 标注记录（GET /api/data/annotations） */
export interface Annotation {
  id: number;
  sample_id: string;
  label_type: string;
  label: string;
  annotator: string;
  created_at: string;
}

/** 标注统计看板（GET /api/data/annotations/stats，FR-DP-005/006） */
export interface AnnotationStats {
  total: number;
  by_type: Record<string, number>;
  by_label: Record<string, number>;
  paired_samples: number;
  agreement: number | null;
}

/* ---------------- 4. 数据飞轮 ---------------- */

/** GET /api/loop/metrics（无 avg_cycle_hours——属 M3/FR-FL-005，未实现） */
export interface LoopMetrics {
  bad_cases_total?: number;
  queue_pending?: number;
  promoted?: number;
  conversion_rate?: number;
  dataset_versions?: number;
  annotations?: number;
  eval_runs?: number;
  flywheel_stage?: string;
}

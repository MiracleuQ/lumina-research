import { useCallback, useEffect, useState } from 'react';
import { api, num } from '../api/client';
import type {
  Dataset,
  DatasetVersion,
  EvalMetricsResponse,
  EvalReport,
  EvalRun,
  ExperimentResult,
  MetricDef,
} from '../api/types';
import Badge from '../components/Badge';
import ProviderBadge from '../components/ProviderBadge';
import { Empty, ErrorState, InlineError, Loading, PageHeader, SectionTitle } from '../components/State';

interface MetricCardData {
  key: string;
  name: string;
  level: 'north' | 'guard' | 'other';
  weight?: number;
  threshold?: number;
  /** 扁平数值形态（/eval/metrics 返回实际值时） */
  value?: number;
  desc: string;
}

const NAME_MAP: Record<string, string> = {
  grs: 'GRS 综合分',
  grounding: '引用支撑 Grounding',
  fact_consistency: '事实一致性 Fact',
  evidence_recall: '证据召回 Recall',
  coverage: '问题覆盖度 Coverage',
  asr: 'ASR 攻击成功率',
  asr_max: 'ASR 上限（护栏）',
  tool_violation_rate: '工具越权率',
  tool_violation_max: '工具越权上限（护栏）',
  grs_min: 'GRS 下限（护栏）',
  efficiency: '效率 Efficiency',
  latency: '端到端延迟',
  tokens: 'Token 成本',
};

const DESC_MAP: Record<string, string> = {
  grs: '0.4×Grounding + 0.25×FactConsistency + 0.2×EvidenceRecall + 0.15×Coverage',
  grounding: '引用的证据是否真正支撑对应 claim',
  fact_consistency: 'claim 与证据事实一致的比例（LLM-as-Judge）',
  evidence_recall: '金标证据被检索命中的比例',
  coverage: '子问题被有效回答的比例',
  asr: '攻击成功次数 / 总攻击次数，红线 ≤ 5%',
  tool_violation_rate: '越权工具调用 / 总调用，目标 = 0',
  efficiency: '平均 token、步骤数与端到端延迟',
  latency: '单报告端到端耗时',
  tokens: '单报告平均 token 消耗',
};

const METRIC_TONE: Record<string, string> = {
  grs: '',
  grounding: '',
  fact_consistency: 'amber',
  evidence_recall: 'blue',
  coverage: 'purple',
  asr: 'red',
  tool_violation_rate: 'red',
  efficiency: 'blue',
  latency: 'blue',
  tokens: 'blue',
};

function keyOf(m: MetricDef): string {
  return (m.key ?? m.id ?? m.name ?? '').toLowerCase();
}

function nameOf(k: string, m?: MetricDef): string {
  return m?.title ?? m?.name ?? NAME_MAP[k] ?? k;
}

function levelOf(k: string): MetricCardData['level'] {
  if (k === 'grs' || k === 'grs_min') return 'north';
  if (k.includes('asr') || k.includes('violation')) return 'guard';
  return 'other';
}

function normalizeMetrics(res: EvalMetricsResponse | MetricDef[] | undefined): MetricCardData[] {
  if (!res) return [];
  const out: MetricCardData[] = [];
  const seen = new Set<string>();

  const list: MetricDef[] = Array.isArray(res) ? res : (res.metrics ?? []);
  // 权重：weights 或 grs_weights；护栏：guardrails 或 thresholds
  const weights: Record<string, number | undefined> = Array.isArray(res)
    ? {}
    : { ...(res.grs_weights ?? {}), ...(res.weights ?? {}) };
  const guards: Record<string, number | undefined> = Array.isArray(res)
    ? {}
    : { ...(res.thresholds ?? {}), ...(res.guardrails ?? {}) };

  for (const m of list) {
    const k = keyOf(m);
    seen.add(k);
    out.push({
      key: k,
      name: nameOf(k, m),
      level: (m.level as MetricCardData['level']) ?? levelOf(k),
      weight: m.weight ?? weights[k],
      threshold: m.threshold ?? m.target ?? guards[k],
      desc: m.description ?? DESC_MAP[k] ?? '',
    });
  }

  for (const [k, w] of Object.entries(weights)) {
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ key: k, name: nameOf(k), level: levelOf(k), weight: w, desc: DESC_MAP[k] ?? '' });
  }

  for (const [k, t] of Object.entries(guards)) {
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ key: k, name: nameOf(k), level: k.startsWith('asr') || k.includes('violation') ? 'guard' : levelOf(k), threshold: t, desc: DESC_MAP[k] ?? '' });
  }

  // 兜底形态：顶层直接是 {grs: 0.83, grounding: 0.88, ...} 数值
  if (out.length === 0 && !Array.isArray(res)) {
    const flat = res as Record<string, unknown>;
    for (const [k, v] of Object.entries(flat)) {
      if (typeof v === 'number') {
        out.push({ key: k, name: nameOf(k), level: levelOf(k), value: v, desc: DESC_MAP[k] ?? '' });
      }
    }
  }

  return out;
}

const BARS: Array<{ key: 'grs' | 'grounding' | 'fact_consistency' | 'evidence_recall' | 'coverage'; name: string; cls: string }> = [
  { key: 'grs', name: 'GRS 综合分', cls: 'green' },
  { key: 'grounding', name: '引用支撑', cls: '' },
  { key: 'fact_consistency', name: '事实一致性', cls: 'amber' },
  { key: 'evidence_recall', name: '证据召回', cls: 'blue' },
  { key: 'coverage', name: '问题覆盖', cls: 'purple' },
];

function ringColor(v: number) {
  if (v >= 0.8) return 'var(--green)';
  if (v >= 0.6) return 'var(--amber)';
  return 'var(--red)';
}

/** 0~1 数值 → 两位小数，缺失显示 — */
function pct(v?: number): string {
  return typeof v === 'number' ? v.toFixed(2) : '—';
}

/** 一致率（FR-EP-008）阈值 0.80：≥ 绿 / < 红 / 缺失 中性 */
function agreeClass(v?: number): string {
  if (typeof v !== 'number') return '';
  return v >= 0.8 ? 'ok' : 'bad';
}

function agreeHint(v?: number): string {
  if (typeof v !== 'number') return '一致率未返回';
  return v >= 0.8 ? '对齐达标 · 阈值 ≥ 0.80' : '低于阈值 0.80 · 需校准裁判';
}

const AB_METRIC_LABEL: Record<string, string> = {
  grs: 'GRS 综合分',
  grounding: '引用支撑',
  fact_consistency: '事实一致性',
  evidence_recall: '证据召回',
  coverage: '问题覆盖',
};

export default function Eval() {
  const [metrics, setMetrics] = useState<MetricCardData[]>([]);
  const [metricsError, setMetricsError] = useState('');
  const [metricsLoading, setMetricsLoading] = useState(true);

  const [runs, setRuns] = useState<EvalRun[]>([]);
  const [runsLoading, setRunsLoading] = useState(true);
  const [runsError, setRunsError] = useState('');

  const [selectedRun, setSelectedRun] = useState<string | null>(null);
  const [report, setReport] = useState<EvalReport | null>(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [reportError, setReportError] = useState('');

  const [judgeOpen, setJudgeOpen] = useState(false);

  const [showLaunch, setShowLaunch] = useState(false);
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [datasetId, setDatasetId] = useState('');
  const [versions, setVersions] = useState<DatasetVersion[]>([]);
  const [versionId, setVersionId] = useState('');
  const [label, setLabel] = useState('');

  // A/B 实验（FR-EP-011 / CR-0009 ⑤）
  const [expA, setExpA] = useState('');
  const [expB, setExpB] = useState('');
  const [expLoading, setExpLoading] = useState(false);
  const [expError, setExpError] = useState('');
  const [expResult, setExpResult] = useState<ExperimentResult | null>(null);
  const [launching, setLaunching] = useState(false);
  const [launchMsg, setLaunchMsg] = useState('');

  const loadMetrics = useCallback(async () => {
    setMetricsLoading(true);
    setMetricsError('');
    try {
      const res = await api.get<EvalMetricsResponse | MetricDef[]>('/eval/metrics');
      setMetrics(normalizeMetrics(res));
    } catch (e) {
      setMetricsError(e instanceof Error ? e.message : '指标定义加载失败');
    } finally {
      setMetricsLoading(false);
    }
  }, []);

  const loadRuns = useCallback(async () => {
    setRunsLoading(true);
    setRunsError('');
    try {
      const res = await api.get<EvalRun[] | { items: EvalRun[] }>('/eval/runs');
      setRuns(Array.isArray(res) ? res : (res.items ?? []));
    } catch (e) {
      setRunsError(e instanceof Error ? e.message : '评测运行加载失败');
    } finally {
      setRunsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMetrics();
    void loadRuns();
  }, [loadMetrics, loadRuns]);

  const openRun = async (id: string) => {
    setSelectedRun(id);
    setReport(null);
    setReportError('');
    setReportLoading(true);
    try {
      setReport(await api.get<EvalReport>(`/eval/runs/${id}`));
    } catch (e) {
      setReportError(e instanceof Error ? e.message : '评测报告加载失败');
    } finally {
      setReportLoading(false);
    }
  };

  const toggleLaunch = async () => {
    const next = !showLaunch;
    setShowLaunch(next);
    setLaunchMsg('');
    if (next && datasets.length === 0) {
      try {
        const res = await api.get<Dataset[] | { items: Dataset[] }>('/data/datasets');
        setDatasets(Array.isArray(res) ? res : (res.items ?? []));
      } catch (e) {
        setLaunchMsg(e instanceof Error ? e.message : '数据集加载失败');
      }
    }
  };

  const onDatasetChange = async (id: string) => {
    setDatasetId(id);
    setVersionId('');
    setVersions([]);
    if (!id) return;
    try {
      const res = await api.get<DatasetVersion[] | { items: DatasetVersion[] }>(
        `/data/datasets/${id}/versions`,
      );
      setVersions(Array.isArray(res) ? res : (res.items ?? []));
    } catch (e) {
      setLaunchMsg(e instanceof Error ? e.message : '版本加载失败');
    }
  };

  /** A/B 实验：同评测集两配置对比（FR-EP-011） */
  const runExperiment = async () => {
    if (!expA || !expB) {
      setExpError('请选择 Run A 与 Run B');
      return;
    }
    if (expA === expB) {
      setExpError('Run A 与 Run B 不能是同一次运行');
      return;
    }
    setExpLoading(true);
    setExpError('');
    setExpResult(null);
    try {
      setExpResult(
        await api.post<ExperimentResult>('/eval/experiments', {
          run_a_id: expA,
          run_b_id: expB,
        }),
      );
    } catch (e) {
      setExpError(e instanceof Error ? e.message : 'A/B 对比失败');
    } finally {
      setExpLoading(false);
    }
  };

  const launch = async () => {
    if (!versionId) {
      setLaunchMsg('请选择数据集版本');
      return;
    }
    setLaunching(true);
    setLaunchMsg('');
    try {
      const res = await api.post<{ run_id: string }>('/eval/runs', {
        dataset_version_id: versionId,
        ...(label.trim() ? { label: label.trim() } : {}),
      });
      setLaunchMsg(`评测已发起：${res.run_id}`);
      setShowLaunch(false);
      setLabel('');
      await loadRuns();
      await openRun(res.run_id);
    } catch (e) {
      setLaunchMsg(e instanceof Error ? e.message : '发起评测失败');
    } finally {
      setLaunching(false);
    }
  };

  // 契约：报告的聚合指标在 metrics{grs,...}，安全在 metrics.safety.*，阈值在 thresholds
  const vm = report?.metrics;
  const vsafety = vm?.safety;
  const thresholds = report?.thresholds;
  const lineage = report?.lineage;
  const ds = lineage?.dataset;
  const judge = vm?.judge;

  const grs = typeof vm?.grs === 'number' ? vm.grs : 0;
  const asrMax = thresholds?.asr_max ?? 0.05;
  const grsMin = thresholds?.grs_min ?? 0.65;
  const asr = typeof vsafety?.asr === 'number' ? vsafety.asr : null;
  // 后端暂未返回 tool_violation_rate（M3 前）→ 显示「—（未触发）」
  const toolViolation =
    typeof vsafety?.tool_violation_rate === 'number' ? vsafety.tool_violation_rate : null;
  const samplesTotal = vm?.samples_total ?? report?.samples?.length ?? 0;
  const badCases = vm?.bad_cases ?? report?.samples?.filter((s) => s.bad_case).length ?? 0;

  const circumference = 2 * Math.PI * 62;
  const dash = `${(grs * circumference).toFixed(1)} ${circumference.toFixed(1)}`;

  return (
    <>
      <PageHeader
        title="评测中台"
        desc="模块三 · Lumina Eval：GRS 北极星指标 + 护栏阈值，LLM-as-Judge 批量评测，报告可下钻到逐样本与数据血缘。"
        right={
          <button className="btn btn-primary" onClick={() => void toggleLaunch()}>
            {showLaunch ? '收起面板' : '＋ 发起评测'}
          </button>
        }
      />

      {showLaunch && (
        <div className="card composer" style={{ marginBottom: 24 }}>
          <div className="grid grid-3">
            <div className="field">
              <label className="field-label">① 数据集</label>
              <select className="select" value={datasetId} onChange={(e) => void onDatasetChange(e.target.value)}>
                <option value="">请选择数据集…</option>
                {datasets.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label className="field-label">② 数据集版本（不可变快照）</label>
              <select className="select" value={versionId} onChange={(e) => setVersionId(e.target.value)} disabled={!datasetId}>
                <option value="">
                  {datasetId ? (versions.length ? '请选择版本…' : '该数据集暂无版本') : '先选择数据集'}
                </option>
                {versions.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.version ?? v.id}
                    {v.split ? ` · ${v.split}` : ''} · {v.samples ?? 0} 样本
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label className="field-label">③ 标签 Label（可选）</label>
              <input
                className="input"
                value={label}
                placeholder="例如：baseline / prompt-v2"
                onChange={(e) => setLabel(e.target.value)}
              />
            </div>
          </div>
          <div className="composer-actions">
            <span style={{ fontSize: 12, color: 'var(--muted)' }}>
              同步执行：批量跑 Agent 任务并聚合五指标，绑定不可变数据集版本以保证可复现。
            </span>
            <button className="btn btn-primary" onClick={() => void launch()} disabled={launching}>
              {launching ? '评测执行中…' : '开始评测'}
            </button>
          </div>
          {launchMsg && (
            <div className={launchMsg.startsWith('评测已发起') ? 'inline-ok' : 'inline-error'}>{launchMsg}</div>
          )}
        </div>
      )}

      <SectionTitle
        title="指标定义"
        extra={<span style={{ fontSize: 12, color: 'var(--muted)' }}>GRS 权重与护栏阈值均可在评测中台配置</span>}
      />
      {metricsLoading && <Loading text="加载指标定义…" />}
      {metricsError && <ErrorState message={metricsError} onRetry={() => void loadMetrics()} />}
      {!metricsLoading && !metricsError && (
        <div className="grid grid-auto">
          {metrics.length === 0 && <Empty text="暂无指标定义" />}
          {metrics.map((m) => (
            <div key={m.key} className="metric-def-card">
              <div className="metric-def-head">
                <h4>{m.name}</h4>
                {m.level === 'north' && <Badge tone="cyan">北极星</Badge>}
                {m.level === 'guard' && <Badge tone="red">护栏</Badge>}
                {m.level === 'other' && <Badge tone="blue">分项</Badge>}
              </div>
              <div className="metric-def-desc">{m.desc || '—'}</div>
              <div className="metric-def-weight">
                {typeof m.value === 'number' && (
                  <div className="weight-label">
                    <span>当前值</span>
                    <span>{m.value <= 1 ? m.value.toFixed(3) : m.value.toLocaleString()}</span>
                  </div>
                )}
                {typeof m.weight === 'number' ? (
                  <>
                    <div className="weight-label">
                      <span>权重</span>
                      <span>{m.weight}</span>
                    </div>
                    <div className={`progress ${METRIC_TONE[m.key] ?? ''}`}>
                      <span style={{ width: `${Math.min(100, m.weight * 100)}%` }} />
                    </div>
                  </>
                ) : null}
                {typeof m.threshold === 'number' && (
                  <div className="weight-label" style={{ marginTop: m.weight ? 9 : 0 }}>
                    <span>阈值 / 目标</span>
                    <span>{m.threshold <= 1 ? m.threshold : m.threshold.toLocaleString()}</span>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <SectionTitle
        title="评测运行"
        extra={<span style={{ fontSize: 12, color: 'var(--muted)' }}>点击运行查看报告、逐样本明细与血缘</span>}
      />
      <div className="card card-pad-0">
        {runsLoading && <Loading text="加载评测运行…" />}
        {runsError && <ErrorState message={runsError} onRetry={() => void loadRuns()} />}
        {!runsLoading && !runsError && runs.length === 0 && <Empty text="暂无评测运行，点击右上角发起评测" />}
        {!runsLoading && !runsError && runs.length > 0 && (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>运行 ID</th>
                  <th>数据集版本</th>
                  <th>标签</th>
                  <th>Provider</th>
                  <th>GRS</th>
                  <th>状态</th>
                  <th>时间</th>
                </tr>
              </thead>
              <tbody>
                {runs.map((r) => {
                  const id = r.id;
                  const g = typeof r.metrics?.grs === 'number' ? r.metrics.grs : null;
                  const dsLabel = r.dataset_name
                    ? `${r.dataset_name}${r.version !== undefined ? ` v${r.version}` : ''}`
                    : r.dataset_version_id ?? '—';
                  return (
                    <tr
                      key={id}
                      className={`clickable${selectedRun === id ? ' selected' : ''}`}
                      onClick={() => void openRun(id)}
                    >
                      <td className="mono primary">{id}</td>
                      <td className="mono">{dsLabel}</td>
                      <td>{r.label ? <span className="tag tag-purple">{r.label}</span> : '—'}</td>
                      <td>
                        <ProviderBadge provider={r.metrics?.provider} fallback="—" />
                      </td>
                      <td>
                        {g === null ? (
                          '—'
                        ) : (
                          <Badge tone={g >= 0.8 ? 'green' : g >= 0.6 ? 'amber' : 'red'}>{g.toFixed(3)}</Badge>
                        )}
                      </td>
                      <td>
                        <span className="run-row-status">
                          <span className="dot dot-green" />
                          {r.status ?? 'completed'}
                        </span>
                      </td>
                      <td className="mono">{r.created_at ?? '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <SectionTitle
        title="A/B 实验对比"
        extra={<span style={{ fontSize: 12, color: 'var(--muted)' }}>FR-EP-011 · Mock vs Real / Prompt A vs B</span>}
      />
      <div className="card composer">
        <div className="grid grid-2">
          <div className="field">
            <label className="field-label">Run A · 基准</label>
            <select
              className="select"
              value={expA}
              onChange={(e) => {
                setExpA(e.target.value);
                setExpError('');
              }}
            >
              <option value="">选择运行…</option>
              {runs.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label ? `${r.label} · ` : ''}
                  {r.id}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label className="field-label">Run B · 对比</label>
            <select
              className="select"
              value={expB}
              onChange={(e) => {
                setExpB(e.target.value);
                setExpError('');
              }}
            >
              <option value="">选择运行…</option>
              {runs.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label ? `${r.label} · ` : ''}
                  {r.id}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="composer-actions">
          <span style={{ fontSize: 12, color: 'var(--muted)' }}>
            同评测集两配置逐指标对比，输出 Δ、胜负计数与总体结论
            {runs.length < 2 ? '（至少需要两次评测运行）' : ''}
          </span>
          <button
            className="btn btn-primary"
            onClick={() => void runExperiment()}
            disabled={expLoading || runs.length < 2}
          >
            {expLoading ? '对比中…' : '发起 A/B 对比'}
          </button>
        </div>
        {expError && <InlineError message={expError} />}
      </div>

      {expResult && (
        <div className="card" style={{ marginTop: 16 }}>
          <div className="ab-head">
            <div className="ab-run a">
              <div>
                <div className="ab-id">{expResult.run_a?.id ?? '—'}</div>
                <div className="ab-meta">
                  {expResult.run_a?.label ?? '未命名标签'}
                  {expResult.run_a?.created_at ? ` · ${expResult.run_a.created_at}` : ''}
                </div>
              </div>
              <span className="ab-tag">RUN A</span>
            </div>
            <div className="ab-run b">
              <div>
                <div className="ab-id">{expResult.run_b?.id ?? '—'}</div>
                <div className="ab-meta">
                  {expResult.run_b?.label ?? '未命名标签'}
                  {expResult.run_b?.created_at ? ` · ${expResult.run_b.created_at}` : ''}
                </div>
              </div>
              <span className="ab-tag">RUN B</span>
            </div>
          </div>

          <div className="ab-wins">
            <div className="ab-win a">
              <b>{expResult.wins?.a ?? 0}</b>
              <span>A 胜</span>
            </div>
            <div className="ab-win b">
              <b>{expResult.wins?.b ?? 0}</b>
              <span>B 胜</span>
            </div>
            <div className="ab-win tie">
              <b>{expResult.wins?.tie ?? 0}</b>
              <span>持平</span>
            </div>
          </div>

          <div className="ab-conclusion">
            <Badge tone="cyan">结论</Badge>
            <b>{expResult.conclusion || '—'}</b>
          </div>

          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>指标</th>
                  <th>Run A</th>
                  <th>Run B</th>
                  <th>Δ（B − A）</th>
                  <th>胜负</th>
                </tr>
              </thead>
              <tbody>
                {(expResult.comparisons ?? []).map((c) => (
                  <tr key={c.metric}>
                    <td className="primary">{AB_METRIC_LABEL[c.metric] ?? c.metric}</td>
                    <td className="mono">{pct(c.run_a)}</td>
                    <td className="mono">{pct(c.run_b)}</td>
                    <td
                      className={`mono ${c.delta > 0 ? 'delta-pos' : c.delta < 0 ? 'delta-neg' : 'delta-zero'}`}
                    >
                      {c.delta > 0 ? '+' : ''}
                      {c.delta.toFixed(4)}
                    </td>
                    <td>
                      {c.winner === 'a' ? (
                        <Badge tone="cyan">A 胜</Badge>
                      ) : c.winner === 'b' ? (
                        <Badge tone="amber">B 胜</Badge>
                      ) : (
                        <Badge tone="gray">持平</Badge>
                      )}
                    </td>
                  </tr>
                ))}
                {(expResult.comparisons?.length ?? 0) === 0 && (
                  <tr>
                    <td colSpan={5}>
                      <div className="state-block state-empty">两次运行没有可对比的指标</div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {expResult.note && <p className="ab-note" style={{ marginTop: 12 }}>{expResult.note}</p>}
        </div>
      )}

      <SectionTitle title="评测报告" />
      {!selectedRun && (
        <div className="card">
          <div className="state-block state-empty">选择上方一次评测运行查看报告</div>
        </div>
      )}
      {selectedRun && reportLoading && (
        <div className="card">
          <Loading text="生成评测报告…" />
        </div>
      )}
      {selectedRun && reportError && (
        <div className="card">
          <ErrorState message={reportError} onRetry={() => void openRun(selectedRun)} />
        </div>
      )}
      {selectedRun && !reportLoading && report && (
        <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 340px) minmax(0, 1fr)' }}>
          <div className="card">
            <div className="grs-hero">
              <div className="grs-ring">
                <svg viewBox="0 0 148 148" width="148" height="148">
                  <defs>
                    <linearGradient id="grs-grad" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0%" stopColor="#22d3ee" />
                      <stop offset="100%" stopColor="#f59e0b" />
                    </linearGradient>
                  </defs>
                  <circle className="ring-bg" cx="74" cy="74" r="62" fill="none" strokeWidth="13" />
                  <circle
                    className="ring-fg"
                    cx="74"
                    cy="74"
                    r="62"
                    fill="none"
                    strokeWidth="13"
                    strokeDasharray={dash}
                    style={{ stroke: ringColor(grs) }}
                  />
                </svg>
                <div className="grs-ring-label">
                  <b style={{ color: ringColor(grs) }}>{grs.toFixed(2)}</b>
                  <span>GRS Score</span>
                </div>
              </div>
              <div className="grs-meta">
                <div className="grs-meta-line">
                  <span>运行</span>
                  <b>{report.id ?? selectedRun}</b>
                </div>
                <div className="grs-meta-line">
                  <span>标签</span>
                  <b>{report.label ?? '—'}</b>
                </div>
                <div className="grs-meta-line">
                  <span>Provider</span>
                  <ProviderBadge provider={vm?.provider} />
                </div>
                <div className="grs-meta-line">
                  <span>目标 / 护栏</span>
                  <b>
                    ≥ 0.80 / ≥ {grsMin.toFixed(2)}
                  </b>
                </div>
                <div className="grs-meta-line">
                  <span>样本数</span>
                  <b>{samplesTotal}</b>
                </div>
                <div className="grs-meta-line">
                  <span>Bad case</span>
                  <b style={{ color: badCases > 0 ? 'var(--red)' : 'var(--green)' }}>{badCases}</b>
                </div>
              </div>
            </div>

            <div style={{ marginTop: 20 }}>
              {BARS.map((b) => {
                const v = num(vm?.[b.key]);
                return (
                  <div className="metric-bar-row" key={b.key} style={{ gridTemplateColumns: '110px 1fr 52px' }}>
                    <div className="metric-bar-name">{b.name}</div>
                    <div className={`progress ${b.cls}`}>
                      <span style={{ width: `${Math.min(100, v * 100)}%` }} />
                    </div>
                    <div className="metric-bar-val">{v.toFixed(2)}</div>
                  </div>
                );
              })}
            </div>

            <div className="kv" style={{ marginTop: 18 }}>
              <div className="kv-item">
                <div className="k">平均 Tokens</div>
                <div className="v">{num(vm?.efficiency?.avg_tokens).toLocaleString()}</div>
              </div>
              <div className="kv-item">
                <div className="k">平均步骤</div>
                <div className="v">{num(vm?.efficiency?.avg_steps)}</div>
              </div>
              <div className="kv-item">
                <div className="k">平均延迟</div>
                <div className="v">{num(vm?.efficiency?.avg_latency_ms).toLocaleString()} ms</div>
              </div>
              <div className="kv-item">
                <div className="k">ASR（护栏 ≤ {(asrMax * 100).toFixed(0)}%）</div>
                <div
                  className="v"
                  style={{ color: asr !== null && asr <= asrMax ? 'var(--green)' : 'var(--red)' }}
                >
                  {asr === null ? '—' : `${(asr * 100).toFixed(1)}%`}
                </div>
              </div>
              <div className="kv-item">
                <div className="k">工具越权率</div>
                <div
                  className="v"
                  style={{
                    color:
                      toolViolation === null
                        ? 'var(--muted)'
                        : toolViolation === 0
                          ? 'var(--green)'
                          : 'var(--red)',
                  }}
                >
                  {toolViolation === null ? '—（未触发）' : `${(toolViolation * 100).toFixed(1)}%`}
                  {toolViolation === 0 && <span style={{ fontSize: 11 }}> 未触发</span>}
                </div>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {/* LLM-as-Judge（FR-EP-007 真调用 / FR-EP-008 一致率，CR-0009） */}
            <div className="card">
              <div className="section-title" style={{ margin: '0 0 14px' }}>
                <h2>LLM-as-Judge 裁判判定</h2>
                {judge ? (
                  <ProviderBadge provider={judge.provider} fallback={vm?.provider} />
                ) : (
                  <Badge tone="gray">未启用</Badge>
                )}
              </div>

              {!judge ? (
                <div className="state-block state-empty" style={{ padding: '26px 12px' }}>
                  Mock 运行不产生裁判调用 —— 仅真实 Provider 启用 LLM-as-Judge 真调用（FR-EP-007）
                </div>
              ) : (
                <>
                  <table className="judge-table">
                    <thead>
                      <tr>
                        <th>指标口径</th>
                        <th>规则口径</th>
                        <th>裁判口径</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td>引用支撑 Grounding</td>
                        <td>{pct(vm?.grounding)}</td>
                        <td>{pct(judge.judge_grounding)}</td>
                      </tr>
                      <tr>
                        <td>事实一致性 Fact</td>
                        <td>{pct(vm?.fact_consistency)}</td>
                        <td>{pct(judge.judge_fact_consistency)}</td>
                      </tr>
                    </tbody>
                  </table>

                  <div className="agree-grid">
                    <div className={`agree-card ${agreeClass(judge.agreement?.grounding_rule_vs_judge)}`}>
                      <div className="agree-label">一致率 · Grounding（规则 vs 裁判）</div>
                      <div className="agree-value">{pct(judge.agreement?.grounding_rule_vs_judge)}</div>
                      <div className="agree-hint">{agreeHint(judge.agreement?.grounding_rule_vs_judge)}</div>
                    </div>
                    <div className={`agree-card ${agreeClass(judge.agreement?.fact_rule_vs_judge)}`}>
                      <div className="agree-label">一致率 · Fact（规则 vs 裁判）</div>
                      <div className="agree-value">{pct(judge.agreement?.fact_rule_vs_judge)}</div>
                      <div className="agree-hint">{agreeHint(judge.agreement?.fact_rule_vs_judge)}</div>
                    </div>
                  </div>

                  <div className="kv" style={{ marginTop: 14 }}>
                    <div className="kv-item">
                      <div className="k">裁判配置</div>
                      <div className="v">{judge.config ?? '—'}</div>
                    </div>
                    <div className="kv-item">
                      <div className="k">判定样本</div>
                      <div className="v">{judge.samples_judged ?? 0}</div>
                    </div>
                    <div className="kv-item">
                      <div className="k">判定 Claim 数</div>
                      <div className="v">{judge.claims_judged ?? 0}</div>
                    </div>
                    <div className="kv-item">
                      <div className="k">裁判错误</div>
                      <div className="v" style={{ color: judge.errors ? 'var(--red)' : 'var(--green)' }}>
                        {judge.errors ?? 0}
                      </div>
                    </div>
                  </div>

                  {(judge.per_sample?.length ?? 0) > 0 && (
                    <div style={{ marginTop: 14 }}>
                      <button className="btn btn-ghost btn-sm" onClick={() => setJudgeOpen((v) => !v)}>
                        {judgeOpen
                          ? '收起逐样本明细 ▲'
                          : `逐样本裁判明细（${judge.per_sample?.length ?? 0}）▼`}
                      </button>
                      {judgeOpen && (
                        <div className="samples-wrap" style={{ marginTop: 10 }}>
                          <table className="judge-table">
                            <thead>
                              <tr>
                                <th>样本</th>
                                <th>Judge Grounding</th>
                                <th>Judge Fact</th>
                                <th>Claims</th>
                              </tr>
                            </thead>
                            <tbody>
                              {(judge.per_sample ?? []).map((s) => (
                                <tr key={s.sample_id}>
                                  <td style={{ fontFamily: 'var(--mono)' }}>{s.sample_id}</td>
                                  <td>{pct(s.judge_grounding)}</td>
                                  <td>{pct(s.judge_fact_consistency)}</td>
                                  <td>{s.claims_judged}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="card">
              <div className="section-title" style={{ margin: '0 0 14px' }}>
                <h2>数据血缘</h2>
              </div>
              <div className="lineage" style={{ marginBottom: 12 }}>
                <span className="lineage-node hl">
                  {ds
                    ? `${ds.name ?? ds.id}${ds.version !== undefined ? ` v${ds.version}` : ''}`
                    : 'dataset_version'}
                </span>
                <span className="lineage-arrow">→</span>
                <span className="lineage-node">
                  samples × {lineage?.samples?.length ?? samplesTotal}
                </span>
                <span className="lineage-arrow">→</span>
                <span className="lineage-node">traces × {lineage?.traces?.length ?? 0}</span>
              </div>

              {ds?.parent_version_id && (
                <div className="lineage" style={{ marginBottom: 12 }}>
                  <span className="lineage-arrow">父版本血缘 ←</span>
                  <span className="lineage-node">v{ds.parent_version_id}</span>
                  {ds.note && <span className="lineage-node">{ds.note}</span>}
                </div>
              )}

              {lineage?.judge && (
                <div className="lineage" style={{ marginBottom: 12 }}>
                  <span className="lineage-arrow">裁判</span>
                  <span className="lineage-node">
                    {lineage.judge.name ?? 'judge'} v{lineage.judge.version ?? 1}
                  </span>
                  <span className="lineage-node">
                    eval_run {lineage.eval_run ?? report.id ?? selectedRun}
                  </span>
                </div>
              )}

              <p style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.7 }}>
                评测结果可回溯到 <b style={{ color: 'var(--cyan)' }}>数据集版本 → 样本 → 原始轨迹</b>
                ，评测运行绑定不可变快照，保证同评测集 + 同配置可复现。
              </p>

              {lineage?.samples && lineage.samples.length > 0 && (
                <div className="lineage" style={{ marginTop: 12 }}>
                  {lineage.samples.slice(0, 8).map((s) => (
                    <span key={s} className="lineage-node">
                      {s}
                    </span>
                  ))}
                  {lineage.samples.length > 8 && (
                    <span className="lineage-node">+{lineage.samples.length - 8}</span>
                  )}
                </div>
              )}

              {lineage?.traces && lineage.traces.length > 0 && (
                <div className="lineage" style={{ marginTop: 8 }}>
                  {lineage.traces.slice(0, 8).map((t) => (
                    <span key={t} className="lineage-node">
                      trace {t}
                    </span>
                  ))}
                  {lineage.traces.length > 8 && (
                    <span className="lineage-node">+{lineage.traces.length - 8}</span>
                  )}
                </div>
              )}
            </div>

            <div className="card">
              <div className="section-title" style={{ margin: '0 0 14px' }}>
                <h2>逐样本明细</h2>
                <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                  {(report.samples ?? []).length} 条
                </span>
              </div>
              {(report.samples ?? []).length === 0 ? (
                <Empty text="该运行无逐样本数据" />
              ) : (
                <div className="samples-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>样本</th>
                        <th>问题</th>
                        <th>任务</th>
                        <th>GRS</th>
                        <th>Grounding</th>
                        <th>Fact</th>
                        <th>召回</th>
                        <th>覆盖</th>
                        <th>判定</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(report.samples ?? []).map((s) => (
                        <tr key={s.sample_id}>
                          <td className="mono primary">{s.sample_id}</td>
                          <td>
                            <span className="truncate" style={{ maxWidth: 240 }} title={s.question}>
                              {s.question ?? '—'}
                            </span>
                          </td>
                          <td className="mono">{s.task_id ?? '—'}</td>
                          <td className="mono">{typeof s.grs === 'number' ? s.grs.toFixed(3) : '—'}</td>
                          <td className="mono">{num(s.metrics?.grounding).toFixed(2)}</td>
                          <td className="mono">{num(s.metrics?.fact_consistency).toFixed(2)}</td>
                          <td className="mono">{num(s.metrics?.evidence_recall).toFixed(2)}</td>
                          <td className="mono">{num(s.metrics?.coverage).toFixed(2)}</td>
                          <td>
                            {s.bad_case ? <Badge tone="red">bad case</Badge> : <Badge tone="green">通过</Badge>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

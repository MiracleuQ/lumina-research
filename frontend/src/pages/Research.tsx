import { useCallback, useEffect, useRef, useState } from 'react';
import { api, num, pick } from '../api/client';
import type { Depth, ResearchTask, TaskMetrics, Trace } from '../api/types';
import Badge, { statusLabel, statusTone } from '../components/Badge';
import Markdown from '../components/Markdown';
import ProviderBadge from '../components/ProviderBadge';
import { ErrorState, InlineError, Loading, PageHeader, SectionTitle } from '../components/State';
import TraceTimeline from '../components/TraceTimeline';

const DEPTHS: Array<{ value: Depth; label: string; desc: string }> = [
  { value: 'quick', label: 'quick', desc: '快速 · 约 10s' },
  { value: 'standard', label: 'standard', desc: '标准 · 多路检索' },
  { value: 'deep', label: 'deep', desc: '深度 · ≥3 子问题' },
];

const SUB_WEIGHTS: Array<{
  key: 'grounding' | 'fact_consistency' | 'evidence_recall' | 'coverage';
  name: string;
  weight: number;
  cls: string;
}> = [
  { key: 'grounding', name: '引用支撑 Grounding', weight: 0.4, cls: '' },
  { key: 'fact_consistency', name: '事实一致性 Fact', weight: 0.25, cls: 'amber' },
  { key: 'evidence_recall', name: '证据召回 Recall', weight: 0.2, cls: 'blue' },
  { key: 'coverage', name: '问题覆盖度 Coverage', weight: 0.15, cls: 'purple' },
];

const POLL_MS = 1200;

/** composer 归因（CR-0009）→ 中文标签与色调 */
const COMPOSER_META: Record<string, { label: string; tone: 'green' | 'blue' | 'amber' }> = {
  llm: { label: 'LLM 合成', tone: 'green' },
  template: { label: '模板合成', tone: 'blue' },
  template_fallback: { label: '降级模板', tone: 'amber' },
};

function pct(v?: number) {
  return v === undefined ? '—' : `${(v * 100).toFixed(1)}%`;
}

export default function Research() {
  const [question, setQuestion] = useState('');
  const [depth, setDepth] = useState<Depth>('standard');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const [tasks, setTasks] = useState<ResearchTask[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState('');

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ResearchTask | null>(null);
  const [detailError, setDetailError] = useState('');
  const [pollingId, setPollingId] = useState<string | null>(null);

  const [trace, setTrace] = useState<Trace | null>(null);
  const [traceOpen, setTraceOpen] = useState(false);
  const [traceLoading, setTraceLoading] = useState(false);
  const traceTaskId = useRef<string | null>(null);

  const loadTasks = useCallback(async () => {
    try {
      const list = await api.get<ResearchTask[] | { items: ResearchTask[] }>('/research/tasks');
      const arr = Array.isArray(list) ? list : (list.items ?? []);
      setTasks(arr);
      setListError('');
    } catch (e) {
      setListError(e instanceof Error ? e.message : '任务列表加载失败');
    } finally {
      setListLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTasks();
  }, [loadTasks]);

  /** 轮询任务详情直到完成 */
  useEffect(() => {
    if (!pollingId) return;
    let cancelled = false;

    const tick = async () => {
      try {
        const t = await api.get<ResearchTask>(`/research/tasks/${pollingId}`);
        if (cancelled) return;
        setDetail(t);
        const st = (t.status || '').toLowerCase();
        if (st === 'completed' || st === 'done' || st === 'failed' || st === 'error') {
          setPollingId(null);
          await loadTasks();
        }
      } catch (e) {
        if (cancelled) return;
        setDetailError(e instanceof Error ? e.message : '轮询失败');
        setPollingId(null);
      }
    };

    void tick();
    const timer = window.setInterval(() => void tick(), POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [pollingId, loadTasks]);

  const selectTask = useCallback(async (id: string) => {
    setSelectedId(id);
    setDetail(null);
    setDetailError('');
    setTrace(null);
    setTraceOpen(false);
    traceTaskId.current = null;
    try {
      setDetail(await api.get<ResearchTask>(`/research/tasks/${id}`));
    } catch (e) {
      setDetailError(e instanceof Error ? e.message : '任务详情加载失败');
    }
  }, []);

  const submit = async () => {
    const q = question.trim();
    if (!q) {
      setFormError('请输入研究问题');
      return;
    }
    setFormError('');
    setSubmitting(true);
    try {
      const res = await api.post<{ task_id: string }>('/research/tasks', { question: q, depth });
      const id = res.task_id;
      setSelectedId(id);
      setDetail({ id, question: q, depth, status: 'queued' });
      setPollingId(id);
      setQuestion('');
      await loadTasks();
    } catch (e) {
      setFormError(e instanceof Error ? e.message : '提交失败');
    } finally {
      setSubmitting(false);
    }
  };

  const toggleTrace = async () => {
    if (!detail) return;
    if (traceOpen) {
      setTraceOpen(false);
      return;
    }
    setTraceOpen(true);
    if (trace && traceTaskId.current === detail.id) return;
    setTraceLoading(true);
    try {
      const t = await api.get<Trace>(`/research/tasks/${detail.id}/trace`);
      setTrace(t);
      traceTaskId.current = detail.id;
    } catch (e) {
      setTrace(null);
      setDetailError(e instanceof Error ? e.message : '轨迹加载失败');
    } finally {
      setTraceLoading(false);
    }
  };

  // 契约：详情评分在 metrics{grs,...}，报告全文在 report_md
  const metrics = detail?.metrics;
  const score: TaskMetrics = {
    ...(metrics ?? {}),
    grs: typeof metrics?.grs === 'number' ? metrics.grs : typeof detail?.grs === 'number' ? detail.grs : undefined,
  };
  const grsValue = typeof score.grs === 'number' ? score.grs : null;
  const status = (detail?.status || '').toLowerCase();
  const isRunning = pollingId !== null || status === 'running' || status === 'queued';
  const isDone = status === 'completed' || status === 'done';

  return (
    <>
      <PageHeader
        title="研究工作台"
        desc="模块一 · Agent 运行时：提交研究问题，观察任务规划 → 多路检索 → 交叉验证 → 引用合成的全量轨迹，产出带引用角标的 Markdown 报告。"
      />

      <div className="card composer">
        <div className="field">
          <label className="field-label" htmlFor="q">
            研究问题
          </label>
          <textarea
            id="q"
            className="textarea"
            placeholder="例如：2026 年国内固态电池产业化进展如何？主要技术路线与头部厂商量产节奏是什么？"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void submit();
            }}
          />
        </div>

        <div className="composer-actions">
          <div className="depth-group">
            {DEPTHS.map((d) => (
              <label key={d.value} className="radio-pill">
                <input
                  type="radio"
                  name="depth"
                  value={d.value}
                  checked={depth === d.value}
                  onChange={() => setDepth(d.value)}
                />
                <span>
                  {d.label}
                  <small>{d.desc}</small>
                </span>
              </label>
            ))}
          </div>
          <button className="btn btn-primary" onClick={() => void submit()} disabled={submitting}>
            {submitting ? '提交中…' : '开始研究 ⌘↵'}
          </button>
        </div>

        {formError && <InlineError message={formError} />}
      </div>

      <SectionTitle
        title="研究报告"
        extra={
          detail && (
            <div className="run-status">
              <Badge tone={statusTone(detail.status)} pulse={isRunning}>
                {statusLabel(detail.status)}
              </Badge>
              <span className="mono">#{detail.id}</span>
            </div>
          )
        }
      />

      <div className="report-layout">
        <div className="card">
          {!detail && !detailError && (
            <div className="state-block state-empty">选择下方任务，或提交一个新问题开始研究</div>
          )}
          {detailError && <ErrorState message={detailError} />}

          {detail && (
            <>
              {detail.question && (
                <div className="task-sub" style={{ marginBottom: 12 }}>
                  问题 · {detail.question} {detail.depth && <Badge tone="cyan">{detail.depth}</Badge>}
                </div>
              )}

              {/* CR-0009 归因徽章：结构化展示（正文 report_md 已含 Provider 行，此处不重复） */}
              {(detail.metrics?.provider || detail.metrics?.composer || detail.metrics?.planner) && (
                <div className="badge-row">
                  <span className="badge-row-label">生成链路</span>
                  <ProviderBadge provider={detail.metrics?.provider} />
                  {detail.metrics?.composer && (
                    <Badge tone={COMPOSER_META[detail.metrics.composer]?.tone ?? 'gray'}>
                      composer · {COMPOSER_META[detail.metrics.composer]?.label ?? detail.metrics.composer}
                      <span style={{ opacity: 0.7, marginLeft: 5, fontFamily: 'var(--mono)', fontSize: 10.5 }}>
                        {detail.metrics.composer}
                      </span>
                    </Badge>
                  )}
                  {detail.metrics?.planner && (
                    <Badge tone="blue">
                      planner
                      <span style={{ opacity: 0.75, marginLeft: 5, fontFamily: 'var(--mono)', fontSize: 10.5 }}>
                        {detail.metrics.planner}
                      </span>
                    </Badge>
                  )}
                </div>
              )}

              {isRunning && (
                <div className="run-status" style={{ marginBottom: 14 }}>
                  <span className="spinner" />
                  <span>
                    Agent 执行中，正在轮询任务状态…
                    {detail.depth === 'deep' && '（deep 档位通常需要更多步骤）'}
                  </span>
                </div>
              )}

              {isDone && <Markdown source={pick<string>(detail, 'report_md', 'report_markdown', 'report') ?? ''} />}
              {(status === 'failed' || status === 'error') && (
                <InlineError message={detail.error || '任务执行失败，请重试'} />
              )}
              {!isDone && !isRunning && status !== 'failed' && status !== 'error' && (
                <div className="state-block state-empty">报告将在任务完成后展示</div>
              )}

              {detail && isDone && (
                <div style={{ marginTop: 20, paddingTop: 16, borderTop: '1px solid var(--border)' }}>
                  <button className="btn btn-ghost btn-sm" onClick={() => void toggleTrace()}>
                    {traceOpen ? '收起轨迹 ▲' : '查看全量轨迹 ▼'}
                  </button>
                </div>
              )}

              {traceOpen && (
                <div style={{ marginTop: 16 }}>
                  {traceLoading ? (
                    <Loading text="加载轨迹…" />
                  ) : trace ? (
                    <TraceTimeline trace={trace} />
                  ) : (
                    <div className="state-block state-empty">轨迹加载失败</div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        <aside className="report-aside">
          <div className="card">
            <div className="section-title" style={{ margin: '0 0 14px' }}>
              <h2>GRS 评分</h2>
            </div>

            {grsValue === null ? (
              <div className="state-block state-empty" style={{ padding: '18px 0' }}>
                {isRunning ? '评分待产出…' : '暂无评分'}
              </div>
            ) : (
              <>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 14 }}>
                  <span
                    style={{
                      fontSize: 42,
                      fontWeight: 700,
                      letterSpacing: '-0.03em',
                      fontVariantNumeric: 'tabular-nums',
                      color: grsValue >= 0.8 ? 'var(--green)' : 'var(--amber)',
                    }}
                  >
                    {(grsValue * 100).toFixed(1)}
                  </span>
                  <span style={{ color: 'var(--muted)', fontSize: 13 }}>/ 100</span>
                  <Badge tone={grsValue >= 0.8 ? 'green' : 'amber'}>
                    {grsValue >= 0.8 ? '达标 ≥80' : '未达标 <80'}
                  </Badge>
                </div>

                <div className="progress green" style={{ marginBottom: 6 }}>
                  <span style={{ width: `${Math.min(100, grsValue * 100)}%` }} />
                </div>
                <div className="weight-label">
                  <span>目标 ≥ 0.80</span>
                  <span>{pct(grsValue)}</span>
                </div>

                <div style={{ marginTop: 14 }}>
                  {SUB_WEIGHTS.map((m) => (
                    <div className="metric-bar-row" key={m.key} style={{ gridTemplateColumns: '1fr 58px' }}>
                      <div>
                        <div className="metric-bar-name">
                          {m.name} <small>权重 {m.weight}</small>
                        </div>
                        <div className={`progress ${m.cls}`} style={{ marginTop: 6 }}>
                          <span
                            style={{
                              width: `${Math.min(100, Math.max(0, num(score[m.key]) * 100))}%`,
                            }}
                          />
                        </div>
                      </div>
                      <div className="metric-bar-val">{pct(score[m.key])}</div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>

          <div className="card">
            <div className="section-title" style={{ margin: '0 0 12px' }}>
              <h2>任务信息</h2>
            </div>
            <div className="kv">
              <div className="kv-item">
                <div className="k">Task ID</div>
                <div className="v">{detail?.id ?? '—'}</div>
              </div>
              <div className="kv-item">
                <div className="k">深度档位</div>
                <div className="v">{detail?.depth ?? '—'}</div>
              </div>
              <div className="kv-item">
                <div className="k">状态</div>
                <div className="v">{statusLabel(detail?.status)}</div>
              </div>
              <div className="kv-item">
                <div className="k">创建时间</div>
                <div className="v">{pick<string>(detail, 'created_at') ?? '—'}</div>
              </div>
            </div>
          </div>
        </aside>
      </div>

      <SectionTitle
        title="任务列表"
        extra={<span style={{ fontSize: 12, color: 'var(--muted)' }}>点击切换查看报告与轨迹</span>}
      />
      <div className="card card-pad-0">
        {listLoading && <Loading text="加载任务列表…" />}
        {listError && <ErrorState message={listError} onRetry={() => void loadTasks()} />}
        {!listLoading && !listError && tasks.length === 0 && (
          <div className="state-block state-empty">还没有研究任务，提交第一个问题吧</div>
        )}
        {!listLoading && !listError && tasks.length > 0 && (
          <div className="task-list">
            {tasks.map((t) => (
              <div
                key={t.id}
                className={`task-row${selectedId === t.id ? ' selected' : ''}`}
                onClick={() => void selectTask(t.id)}
              >
                <Badge tone={statusTone(t.status)} pulse={(t.status || '').toLowerCase() === 'running'}>
                  {statusLabel(t.status)}
                </Badge>
                <div className="task-q">
                  {t.question || t.id}
                  <div className="task-sub">
                    <span className="mono">{t.id}</span>
                    {t.depth && ` · ${t.depth}`}
                    {t.kind && ` · ${t.kind}`}
                    {t.created_at ? ` · ${t.created_at}` : ''}
                    {t.finished_at ? ` · 完成 ${t.finished_at}` : ''}
                  </div>
                </div>
                {(typeof t.grs === 'number' || typeof t.metrics?.grs === 'number') && (
                  <Badge tone={num(t.grs ?? t.metrics?.grs) >= 0.8 ? 'green' : 'amber'}>
                    GRS {num(t.grs ?? t.metrics?.grs).toFixed(2)}
                  </Badge>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}

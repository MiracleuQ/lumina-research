import { useCallback, useEffect, useState } from 'react';
import { api, pick } from '../api/client';
import type { BadCase, Dataset, LoopMetrics } from '../api/types';
import Badge, { statusTone } from '../components/Badge';
import MetricCard from '../components/MetricCard';
import { Empty, ErrorState, Loading, PageHeader, SectionTitle } from '../components/State';

const STATUS_LABEL: Record<string, string> = {
  queue: '排队中',
  annotating: '标注中',
  dataset: '已入数据集',
  verified: '已验证',
};

export default function Loop() {
  const [metrics, setMetrics] = useState<LoopMetrics | null>(null);
  const [metricsError, setMetricsError] = useState('');
  const [metricsLoading, setMetricsLoading] = useState(true);

  const [items, setItems] = useState<BadCase[]>([]);
  const [itemsLoading, setItemsLoading] = useState(true);
  const [itemsError, setItemsError] = useState('');

  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [expanding, setExpanding] = useState<string | null>(null);
  const [datasetId, setDatasetId] = useState('');
  const [note, setNote] = useState('');
  const [promoting, setPromoting] = useState(false);
  const [msg, setMsg] = useState('');

  const loadMetrics = useCallback(async () => {
    setMetricsLoading(true);
    setMetricsError('');
    try {
      setMetrics(await api.get<LoopMetrics>('/loop/metrics'));
    } catch (e) {
      setMetricsError(e instanceof Error ? e.message : '飞轮健康度加载失败');
    } finally {
      setMetricsLoading(false);
    }
  }, []);

  const loadItems = useCallback(async () => {
    setItemsLoading(true);
    setItemsError('');
    try {
      const res = await api.get<BadCase[] | { items: BadCase[] }>('/data/bad-cases');
      setItems(Array.isArray(res) ? res : (res.items ?? []));
    } catch (e) {
      setItemsError(e instanceof Error ? e.message : '回流队列加载失败');
    } finally {
      setItemsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMetrics();
    void loadItems();
  }, [loadMetrics, loadItems]);

  const toggle = async (id: string) => {
    setMsg('');
    if (expanding === id) {
      setExpanding(null);
      return;
    }
    setExpanding(id);
    setDatasetId('');
    setNote('');
    if (datasets.length === 0) {
      try {
        const res = await api.get<Dataset[] | { items: Dataset[] }>('/data/datasets');
        setDatasets(Array.isArray(res) ? res : (res.items ?? []));
      } catch (e) {
        setMsg(e instanceof Error ? e.message : '数据集加载失败');
      }
    }
  };

  const promote = async (id: string) => {
    if (!datasetId) {
      setMsg('请先选择目标数据集');
      return;
    }
    setPromoting(true);
    setMsg('');
    try {
      await api.post(`/loop/bad-cases/${id}/promote`, {
        dataset_id: datasetId,
        note: note.trim() || 'promoted from bad case queue',
      });
      setMsg(`已升级：${id} → 新数据集版本（不可变，血缘指向父版本）`);
      setExpanding(null);
      await Promise.all([loadItems(), loadMetrics()]);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : '升级失败');
    } finally {
      setPromoting(false);
    }
  };

  // 契约字段：bad_cases_total / queue_pending / promoted / conversion_rate / dataset_versions
  // / annotations / eval_runs / flywheel_stage（无 avg_cycle_hours——M3/FR-FL-005 未实现）
  const queue = metrics?.queue_pending ?? items.filter((i) => i.status === 'queue').length;
  const conversion = metrics?.conversion_rate ?? 0;
  const growth = metrics?.dataset_versions ?? 0;
  const promoted = metrics?.promoted ?? 0;
  const badCasesTotal = metrics?.bad_cases_total ?? items.length;
  const annotations = metrics?.annotations ?? 0;
  const evalRuns = metrics?.eval_runs ?? 0;
  const stage = metrics?.flywheel_stage;
  const cycle = pick<number>(metrics, 'avg_cycle_hours');
  const hasCycle = typeof cycle === 'number' && cycle > 0;

  return (
    <>
      <PageHeader
        title="数据飞轮"
        desc="模块四 · Lumina Loop：bad case 入标注队列 → 一键升级为数据集版本 → 回归评测 → 指导 Prompt / 知识库 / 护栏优化，让每条轨迹都变成资产。"
        right={stage ? <Badge tone="cyan">飞轮阶段 · {stage}</Badge> : undefined}
      />

      <SectionTitle
        title="飞轮健康度"
        extra={<span style={{ fontSize: 12, color: 'var(--muted)' }}>GET /loop/metrics</span>}
      />
      {metricsLoading && <Loading text="加载飞轮健康度…" />}
      {metricsError && <ErrorState message={metricsError} onRetry={() => void loadMetrics()} />}
      {!metricsLoading && !metricsError && (
        <div className="grid grid-4">
          <div className="loop-card">
            <h4>回流队列</h4>
            <div className="loop-value" style={{ color: queue > 0 ? 'var(--amber)' : 'var(--green)' }}>
              {queue}
            </div>
            <div className="loop-sub">待标注 / 待升级的 bad case</div>
          </div>
          <div className="loop-card">
            <h4>回流转化率</h4>
            <div className="loop-value" style={{ color: 'var(--cyan)' }}>
              {(conversion * 100).toFixed(1)}%
            </div>
            <div className="loop-sub">bad case → 评测集资产的比例</div>
          </div>
          <div className="loop-card">
            <h4>评测集规模</h4>
            <div className="loop-value" style={{ color: 'var(--purple)' }}>
              {growth}
            </div>
            <div className="loop-sub">累计数据集版本 / 样本增长</div>
          </div>
          <div className="loop-card">
            <h4>回流周期</h4>
            <div className="loop-value" style={{ color: hasCycle ? 'var(--green)' : 'var(--muted)' }}>
              {hasCycle ? `${(cycle as number).toFixed(1)}h` : '—'}
            </div>
            <div className="loop-sub">
              {hasCycle ? 'bad case → 入评测集平均耗时' : 'M3 / FR-FL-005 待实现'}
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-5" style={{ marginTop: 16 }}>
        <MetricCard label="累计 bad case" value={badCasesTotal} hint="bad_cases_total · 累计入队" tone="amber" />
        <MetricCard label="已升级资产" value={promoted} hint="promoted · 转为数据集版本" tone="green" />
        <MetricCard label="标注条数" value={annotations} hint="annotations · 人工标注累计" tone="cyan" />
        <MetricCard label="评测运行" value={evalRuns} hint="eval_runs · 回归评测批次" tone="purple" />
        <MetricCard
          label="当前排队"
          value={items.filter((i) => i.status === 'queue').length}
          hint="queue 状态样本"
          tone="amber"
        />
      </div>

      <SectionTitle
        title="回流队列"
        extra={
          <div className="legend">
            <span>
              <span className="dot dot-amber" /> queue
            </span>
            <span>
              <span className="dot dot-cyan" /> annotating
            </span>
            <span>
              <span className="dot dot-green" /> dataset
            </span>
          </div>
        }
      />
      <div className="card card-pad-0">
        {itemsLoading && <Loading text="加载回流队列…" />}
        {itemsError && <ErrorState message={itemsError} onRetry={() => void loadItems()} />}
        {!itemsLoading && !itemsError && items.length === 0 && (
          <Empty text="队列为空——在评测报告中发现 bad case 后会回流到这里" />
        )}
        {!itemsLoading && !itemsError && items.length > 0 && (
          <div>
            {items.map((b) => (
              <div key={b.id} style={{ borderBottom: '1px solid rgba(148,163,184,0.1)', padding: '14px 18px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 13, flexWrap: 'wrap' }}>
                  <Badge tone={statusTone(b.status === 'queue' ? 'queued' : b.status === 'dataset' ? 'completed' : 'running')}>
                    {STATUS_LABEL[b.status] ?? b.status}
                  </Badge>
                  <div style={{ flex: 1, minWidth: 220 }}>
                    <div style={{ fontSize: 13.5, color: 'var(--text)' }}>
                      {b.question || b.reason || '评测发现的低分样本'}
                    </div>
                    {b.question && b.reason && <div className="task-sub">原因 · {b.reason}</div>}
                    <div className="task-sub">
                      <span className="mono">{b.id}</span>
                      {b.sample_id && ` · sample ${b.sample_id}`}
                      {b.source_run_id && ` · run ${b.source_run_id}`}
                      {b.task_id && ` · task ${b.task_id}`}
                      {b.dataset_version_id && ` · 已绑定版本 ${b.dataset_version_id}`}
                      {b.created_at ? ` · ${b.created_at}` : ''}
                    </div>
                  </div>
                  <button
                    className="btn btn-sm"
                    disabled={b.status === 'dataset'}
                    onClick={() => void toggle(b.id)}
                  >
                    {b.status === 'dataset' ? '已资产化 ✓' : expanding === b.id ? '收起 ▲' : '升级为数据集版本 ▲'}
                  </button>
                </div>

                {expanding === b.id && (
                  <div className="promote-form">
                    <div className="field">
                      <label className="field-label">目标数据集</label>
                      <select className="select" value={datasetId} onChange={(e) => setDatasetId(e.target.value)}>
                        <option value="">{datasets.length ? '请选择数据集…' : '暂无数据集，请先在数据中台创建'}</option>
                        {datasets.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="field">
                      <label className="field-label">版本说明 Note</label>
                      <input
                        className="input"
                        value={note}
                        placeholder="例如：补入 3 条引用错配样本"
                        onChange={(e) => setNote(e.target.value)}
                      />
                    </div>
                    <button className="btn btn-primary" disabled={promoting} onClick={() => void promote(b.id)}>
                      {promoting ? '升级中…' : '确认升级'}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {msg && <div className={msg.startsWith('已升级') ? 'inline-ok' : 'inline-error'}>{msg}</div>}
    </>
  );
}

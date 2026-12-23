/**
 * 标注工作台页面（FR-DP-005/006，CR-0010）。
 *
 * 功能：
 * 1. 标注统计看板：总量、按 label_type/label 分布、双标注一致率
 * 2. 待标注队列：从 bad case 回流队列取样本，进入标注
 * 3. 标注提交：选择 label_type、输入 label、标注人，提交到 /api/data/annotations
 * 4. 已标注列表：查看历史标注记录
 */
import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';
import type { Annotation, AnnotationStats, BadCase } from '../api/types';
import Badge from '../components/Badge';
import { Empty, ErrorState, Loading, PageHeader, SectionTitle } from '../components/State';

const LABEL_TYPES = ['citation_correctness', 'evidence_sufficiency', 'risk_tag'] as const;
type LabelType = (typeof LABEL_TYPES)[number];
const LABEL_TYPE_NAME: Record<LabelType, string> = {
  citation_correctness: '引用正确性',
  evidence_sufficiency: '证据充分性',
  risk_tag: '风险标签',
};

function statCard(title: string, value: string | number, sub?: string) {
  return (
    <div className="card" style={{ padding: 16, minWidth: 150 }}>
      <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 6 }}>{title}</div>
      <div style={{ fontSize: 24, fontWeight: 600, letterSpacing: '-0.5px' }}>{value}</div>
      {sub && <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 4 }}>{sub}</div>}
    </div>
  );
}

export default function Annotation() {
  const [stats, setStats] = useState<AnnotationStats | null>(null);
  const [statsLoading, setStatsLoading] = useState(false);
  const [statsError, setStatsError] = useState('');

  const [queue, setQueue] = useState<BadCase[]>([]);
  const [queueLoading, setQueueLoading] = useState(false);
  const [queueError, setQueueError] = useState('');

  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const [annLoading, setAnnLoading] = useState(false);
  const [annError, setAnnError] = useState('');

  // 标注表单状态
  const [form, setForm] = useState<{
    sample_id: string;
    label_type: LabelType;
    label: string;
    annotator: string;
  }>({
    sample_id: '',
    label_type: LABEL_TYPES[0],
    label: '',
    annotator: 'anonymous',
  });
  const [submitting, setSubmitting] = useState(false);
  const [submitMsg, setSubmitMsg] = useState('');

  const loadStats = useCallback(async () => {
    setStatsLoading(true);
    setStatsError('');
    try {
      const res = await api.get<AnnotationStats>('/data/annotations/stats');
      setStats(res);
    } catch (e) {
      setStatsError(e instanceof Error ? e.message : '统计加载失败');
    } finally {
      setStatsLoading(false);
    }
  }, []);

  const loadQueue = useCallback(async () => {
    setQueueLoading(true);
    setQueueError('');
    try {
      const res = await api.get<BadCase[] | { items: BadCase[] }>('/loop/bad-cases');
      const arr = Array.isArray(res) ? res : (res.items ?? []);
      setQueue(arr.filter((b) => b.status === 'queue' || b.status === 'annotating'));
    } catch (e) {
      setQueueError(e instanceof Error ? e.message : '队列加载失败');
    } finally {
      setQueueLoading(false);
    }
  }, []);

  const loadAnnotations = useCallback(async () => {
    setAnnLoading(true);
    setAnnError('');
    try {
      const res = await api.get<Annotation[]>('/data/annotations');
      setAnnotations(res);
    } catch (e) {
      setAnnError(e instanceof Error ? e.message : '标注历史加载失败');
    } finally {
      setAnnLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStats();
    void loadQueue();
    void loadAnnotations();
  }, [loadStats, loadQueue, loadAnnotations]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.sample_id || !form.label.trim()) {
      setSubmitMsg('请选择样本并填写标签');
      return;
    }
    setSubmitting(true);
    setSubmitMsg('');
    try {
      await api.post('/data/annotations', {
        sample_id: form.sample_id,
        label_type: form.label_type,
        label: form.label.trim(),
        annotator: form.annotator.trim() || 'anonymous',
      });
      setSubmitMsg('标注提交成功 ✅');
      setForm({ ...form, label: '' });
      void loadAnnotations();
      void loadStats();
    } catch (e) {
      setSubmitMsg(e instanceof Error ? e.message : '提交失败');
    } finally {
      setSubmitting(false);
    }
  };

  const pickSample = (sample_id: string) => {
    setForm({ ...form, sample_id });
  };

  return (
    <>
      <PageHeader
        title="标注工作台"
        desc="模块二 · Lumina Data：人工标注 claim 级标签（引用正确性 / 证据充分性 / 风险标签），双标注一致率，产出高质量评测集资产（FR-DP-005/006）。"
      />

      {/* 统计看板 */}
      <SectionTitle title="标注统计" />
      {statsLoading ? (
        <div style={{ gridColumn: '1 / -1' }}><Loading text="加载统计…" /></div>
      ) : statsError ? (
        <div style={{ gridColumn: '1 / -1' }}><ErrorState message={statsError} onRetry={() => void loadStats()} /></div>
      ) : null}
      {stats && (
        <div className="grid grid-auto" style={{ gap: 12, marginBottom: 20 }}>
          {statCard('总标注数', stats.total)}
          {statCard('双标注样本', stats.paired_samples)}
          {statCard('一致率', stats.agreement ?? '—', stats.agreement != null ? `${(stats.agreement * 100).toFixed(1)}%` : '—')}
          {statCard('待标注队列', queue.length)}
        </div>
      )}

      {/* 待标注队列 */}
      <SectionTitle title="待标注队列（来自数据飞轮 bad case）" />
      <div className="card card-pad-0">
        {queueLoading && <Loading text="加载队列…" />}
        {queueError && <ErrorState message={queueError} onRetry={() => void loadQueue()} />}
        {!queueLoading && !queueError && queue.length === 0 && (
          <Empty text="暂无待标注样本，可先在评测中台产生 bad case 并入队" />
        )}
        {!queueLoading && !queueError && queue.length > 0 && (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>样本 ID</th>
                  <th>问题</th>
                  <th>状态</th>
                  <th>原因</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {queue.map((b) => (
                  <tr key={b.id}>
                    <td className="mono">{b.sample_id ?? b.id}</td>
                    <td>
                      <span className="truncate" title={b.question}>
                        {b.question ?? '—'}
                      </span>
                    </td>
                    <td>
                      <Badge tone={b.status === 'queue' ? 'amber' : 'cyan'}>
                        {b.status}
                      </Badge>
                    </td>
                    <td className="truncate" style={{ maxWidth: 200 }} title={b.reason}>
                      {b.reason ?? '—'}
                    </td>
                    <td>
                      <button
                        className="btn btn-primary btn-sm"
                        onClick={() => pickSample(b.sample_id ?? b.id)}
                        disabled={!!form.sample_id}
                      >
                        {form.sample_id === b.sample_id ? '已选中' : '选为标注样本'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 标注表单 */}
      <SectionTitle title="提交标注" />
      <div className="card card-pad-0">
        <form onSubmit={handleSubmit} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr 1fr auto', gap: 10, alignItems: 'end' }}>
          <div>
            <label style={{ display: 'block', fontSize: 12, color: 'var(--muted)', marginBottom: 4 }}>样本 ID</label>
            <select
              className="input"
              value={form.sample_id}
              onChange={(e) => setForm({ ...form, sample_id: e.target.value })}
              disabled={submitting}
            >
              <option value="">— 选择样本 —</option>
              {queue.map((b) => (
                <option key={b.id} value={b.sample_id ?? b.id}>
                  {b.sample_id ?? b.id} · {(b.question ?? '').slice(0, 40)}{(b.question?.length ?? 0) > 40 ? '…' : ''}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label style={{ display: 'block', fontSize: 12, color: 'var(--muted)', marginBottom: 4 }}>标签类型</label>
            <select
              className="input"
              value={form.label_type as string}
              onChange={(e) => setForm({ ...form, label_type: e.target.value as LabelType })}
              disabled={submitting}
            >
              {LABEL_TYPES.map((t) => (
                <option key={t} value={t}>
                  {LABEL_TYPE_NAME[t]} ({t})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label style={{ display: 'block', fontSize: 12, color: 'var(--muted)', marginBottom: 4 }}>标签值</label>
            <input
              className="input"
              value={form.label}
              onChange={(e) => setForm({ ...form, label: e.target.value })}
              placeholder="如：引用正确 / 证据不足 / 风险高"
              disabled={submitting}
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: 12, color: 'var(--muted)', marginBottom: 4 }}>标注人</label>
            <input
              className="input"
              value={form.annotator}
              onChange={(e) => setForm({ ...form, annotator: e.target.value })}
              disabled={submitting}
            />
          </div>
          <div style={{ gridColumn: '1 / -1', color: 'var(--muted)', fontSize: 11.5 }}>
            {submitMsg}
          </div>
          <button
            className="btn btn-primary"
            disabled={submitting || !form.sample_id || !form.label.trim()}
            style={{ gridColumn: 'span 2', justifySelf: 'start' }}
          >
            {submitting ? '提交中…' : '提交标注'}
          </button>
        </form>
      </div>

      {/* 已标注历史 */}
      <SectionTitle title="标注历史" />
      <div className="card card-pad-0">
        {annLoading && <Loading text="加载历史…" />}
        {annError && <ErrorState message={annError} onRetry={() => void loadAnnotations()} />}
        {!annLoading && !annError && annotations.length === 0 && <Empty text="暂无标注记录" />}
        {!annLoading && !annError && annotations.length > 0 && (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>标注 ID</th>
                  <th>样本 ID</th>
                  <th>类型</th>
                  <th>标签</th>
                  <th>标注人</th>
                  <th>时间</th>
                </tr>
              </thead>
              <tbody>
                {annotations.map((a) => (
                  <tr key={a.id}>
                    <td className="mono">#{a.id}</td>
                    <td className="mono truncate" style={{ maxWidth: 140 }} title={a.sample_id}>
                      {a.sample_id}
                    </td>
                    <td>
                      <Badge tone="blue">{LABEL_TYPE_NAME[a.label_type as LabelType] ?? a.label_type}</Badge>
                    </td>
                    <td className="primary">{a.label}</td>
                    <td className="mono">{a.annotator}</td>
                    <td className="mono">{a.created_at}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}

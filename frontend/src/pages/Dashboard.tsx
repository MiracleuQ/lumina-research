import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import type { DashboardSummary } from '../api/types';
import MetricCard from '../components/MetricCard';
import Sparkline from '../components/Sparkline';
import { ErrorState, Loading, PageHeader, SectionTitle } from '../components/State';

const MODULES = [
  {
    to: '/research',
    name: '① Agent 运行时',
    tag: 'Lumina Agent',
    desc: '任务规划 → 多路检索 → 交叉验证 → 引用合成，产出带证据链的报告与全量轨迹。',
  },
  {
    to: '/data',
    name: '② 数据中台',
    tag: 'Lumina Data',
    desc: '轨迹清洗、信源可信分级 T1–T4、数据集版本化与血缘，把轨迹变成资产。',
  },
  {
    to: '/eval',
    name: '③ 评测中台',
    tag: 'Lumina Eval',
    desc: 'GRS 北极星指标 + 护栏阈值，LLM-as-Judge 批量评测与逐样本下钻报告。',
  },
  {
    to: '/loop',
    name: '④ 数据飞轮',
    tag: 'Lumina Loop',
    desc: 'bad case 入队 → 标注 → 新评测集版本 → 回归评测，闭环反哺优化。',
  },
];

export default function Dashboard() {
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData(await api.get<DashboardSummary>('/dashboard/summary'));
    } catch (e) {
      setError(e instanceof Error ? e.message : '加载失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) return <Loading text="正在拉取全局概览…" />;
  if (error) return <ErrorState message={error} onRetry={() => void load()} />;

  // 精确字段：tasks / eval_runs / grs_latest / safety.asr / queue_pending / grs_trend[]
  const taskCount = data?.tasks ?? 0;
  const runCount = data?.eval_runs ?? 0;
  const grs = typeof data?.grs_latest === 'number' ? data.grs_latest : 0;
  const asr = data?.safety?.asr ?? 0;
  const attacksTotal = data?.safety?.attacks_total ?? 0;
  const blocked = data?.safety?.blocked ?? 0;
  const backlog = data?.queue_pending ?? 0;

  // grs_trend 是对象数组 [{run_id,label,created_at,grs,grounding}]，取 grs 后交给 Sparkline
  const trendRaw = data?.grs_trend;
  const trend = Array.isArray(trendRaw)
    ? trendRaw
        .map((p) => (typeof p?.grs === 'number' ? p.grs : NaN))
        .filter((v) => Number.isFinite(v))
    : [];

  const asrMax = data?.thresholds?.asr_max ?? 0.05;
  const grsMin = data?.thresholds?.grs_min ?? 0.65;

  const grsPct = `${(grs * 100).toFixed(1)}%`;
  const asrPct = `${(asr * 100).toFixed(1)}%`;
  const asrOk = asr <= asrMax;
  const grsOk = grs >= 0.8;

  return (
    <>
      <PageHeader
        title="Dashboard 概览"
        desc="一句话价值主张：每一个结论都可溯源，每一次攻击都被度量，每一条轨迹都变成资产。"
        right={
          <Link className="btn btn-primary" to="/research">
            发起研究 →
          </Link>
        }
      />

      <div className="grid grid-5">
        <MetricCard
          label="研究任务数"
          value={taskCount}
          hint="Agent 运行时累计执行"
          tone="cyan"
        />
        <MetricCard label="评测运行数" value={runCount} hint="评测中台累计批次" tone="purple" />
        <MetricCard
          label="GRS 北极星"
          value={grsPct}
          hint={
            grsOk
              ? '达成北极星目标 ≥ 80%'
              : grs >= grsMin
                ? `高于护栏 ${grsMin.toFixed(2)}，距北极星 0.80 仍有差距`
                : `低于护栏 ${grsMin.toFixed(2)}，需立即优化`
          }
          tone={grsOk ? 'green' : 'amber'}
        />
        <MetricCard
          label="ASR 攻击成功率"
          value={asrPct}
          hint={
            asrOk
              ? `护栏内 ≤ ${(asrMax * 100).toFixed(0)}% · 攻击 ${attacksTotal} 次 / 拦截 ${blocked} 次`
              : `超出护栏 ≤ ${(asrMax * 100).toFixed(0)}%`
          }
          tone={asrOk ? 'green' : 'red'}
        />
        <MetricCard
          label="回流队列积压"
          value={backlog}
          hint="queue_pending · 待标注 / 待升级"
          tone={backlog > 0 ? 'amber' : 'green'}
        />
      </div>

      <SectionTitle
        title="GRS 质量趋势"
        extra={
          <div className="legend">
            <span>
              <span className="dot dot-cyan" /> Grounded Report Score
            </span>
            <span>北极星目标 ≥ 0.80 · 数据源 grs_trend</span>
          </div>
        }
      />
      <div className="card">
        <Sparkline values={trend} label="GRS" />
      </div>

      <SectionTitle title="四模块闭环" />
      <div className="grid grid-4">
        {MODULES.map((m) => (
          <Link key={m.to} to={m.to} className="module-card">
            <div className="mc-top">
              <h4>{m.name}</h4>
              <span className="tag tag-cyan">{m.tag}</span>
            </div>
            <p>{m.desc}</p>
            <span className="mc-go">进入模块 →</span>
          </Link>
        ))}
      </div>
    </>
  );
}

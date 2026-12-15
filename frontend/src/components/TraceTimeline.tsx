import Badge from './Badge';
import type { Trace, TraceStep } from '../api/types';

/** trace type 枚举：guardrail | plan | retrieve | verify | write | score */
const TYPE_TONE: Record<string, 'cyan' | 'green' | 'amber' | 'purple' | 'blue' | 'gray' | 'red'> = {
  guardrail: 'red',
  plan: 'purple',
  retrieve: 'blue',
  verify: 'amber',
  write: 'green',
  score: 'cyan',
};

function toneOf(type: string) {
  return TYPE_TONE[(type || '').toLowerCase()] ?? 'gray';
}

function field(v?: string) {
  if (!v) return null;
  const text = v.trim();
  if (!text) return null;
  return text.length > 420 ? `${text.slice(0, 420)}…` : text;
}

function StepBody({ step }: { step: TraceStep }) {
  const input = field(step.input);
  const output = field(step.output);
  return (
    <div className="step-body">
      {input && (
        <div className="step-field">
          <span className="step-field-label">input</span>
          <pre>{input}</pre>
        </div>
      )}
      {output && (
        <div className="step-field">
          <span className="step-field-label">output</span>
          <pre>{output}</pre>
        </div>
      )}
      {step.meta && Object.keys(step.meta).length > 0 && (
        <div className="step-field">
          <span className="step-field-label">meta</span>
          <pre>{JSON.stringify(step.meta)}</pre>
        </div>
      )}
    </div>
  );
}

/** 按步骤时间线展示 trace：type / input / output / tokens / latency */
export default function TraceTimeline({ trace }: { trace: Trace }) {
  const steps = trace?.steps ?? [];
  if (!steps.length) {
    return <div className="state-block state-empty">该任务暂无轨迹步骤</div>;
  }

  const totalTokens = steps.reduce((s, x) => s + (x.tokens ?? 0), 0);
  const totalLatency = steps.reduce((s, x) => s + (x.latency ?? 0), 0);

  return (
    <div className="trace">
      <div className="trace-summary">
        <Badge tone="cyan">{steps.length} 步</Badge>
        <Badge tone="purple">{totalTokens.toLocaleString()} tokens</Badge>
        <Badge tone="amber">{(totalLatency / 1000).toFixed(2)}s 总耗时</Badge>
        {trace.clean_status && <Badge tone="green">清洗：{trace.clean_status}</Badge>}
      </div>

      <ol className="timeline">
        {steps.map((s, i) => (
          <li key={`${s.no}-${i}`} className="timeline-item">
            <span className={`timeline-node node-${toneOf(s.type)}`} />
            <div className="timeline-card">
              <div className="timeline-head">
                <span className="step-no">#{s.no ?? i + 1}</span>
                <Badge tone={toneOf(s.type)}>{s.type}</Badge>
                <span className="step-title">{s.title || '—'}</span>
                <span className="step-metrics">
                  {typeof s.tokens === 'number' && <span>{s.tokens.toLocaleString()} tok</span>}
                  {typeof s.latency === 'number' && <span>{s.latency.toLocaleString()} ms</span>}
                </span>
              </div>
              <StepBody step={s} />
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

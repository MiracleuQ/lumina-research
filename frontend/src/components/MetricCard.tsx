import type { ReactNode } from 'react';

interface Props {
  label: string;
  value: string | number;
  unit?: string;
  hint?: string;
  tone?: 'cyan' | 'amber' | 'green' | 'red' | 'purple';
  trend?: 'up' | 'down' | 'flat';
  children?: ReactNode;
}

/** 大数字 + 小标签的指标卡 */
export default function MetricCard({ label, value, unit, hint, tone = 'cyan', trend, children }: Props) {
  return (
    <div className={`metric-card tone-${tone}`}>
      <div className="metric-label">
        {label}
        {trend && (
          <span className={`metric-trend trend-${trend}`}>
            {trend === 'up' ? '▲' : trend === 'down' ? '▼' : '■'}
          </span>
        )}
      </div>
      <div className="metric-value">
        {value}
        {unit && <span className="metric-unit">{unit}</span>}
      </div>
      {hint && <div className="metric-hint">{hint}</div>}
      {children}
    </div>
  );
}

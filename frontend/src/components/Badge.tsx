import type { ReactNode } from 'react';

export type BadgeTone = 'green' | 'red' | 'amber' | 'blue' | 'cyan' | 'gray' | 'purple';

const TONE_LABEL: Record<BadgeTone, string> = {
  green: 'badge-green',
  red: 'badge-red',
  amber: 'badge-amber',
  blue: 'badge-blue',
  cyan: 'badge-cyan',
  gray: 'badge-gray',
  purple: 'badge-purple',
};

interface Props {
  tone?: BadgeTone;
  children: ReactNode;
  pulse?: boolean;
  className?: string;
}

export default function Badge({ tone = 'gray', children, pulse = false, className = '' }: Props) {
  return (
    <span className={`badge ${TONE_LABEL[tone]}${pulse ? ' badge-pulse' : ''} ${className}`.trim()}>
      {children}
    </span>
  );
}

/** 任务状态 → 徽章色调 */
export function statusTone(status?: string): BadgeTone {
  switch ((status || '').toLowerCase()) {
    case 'completed':
    case 'done':
    case 'success':
      return 'green';
    case 'failed':
    case 'error':
      return 'red';
    case 'running':
      return 'cyan';
    case 'queued':
    case 'pending':
      return 'amber';
    default:
      return 'gray';
  }
}

/** 任务状态 → 中文文案 */
export function statusLabel(status?: string): string {
  switch ((status || '').toLowerCase()) {
    case 'completed':
    case 'done':
    case 'success':
      return '已完成';
    case 'failed':
    case 'error':
      return '失败';
    case 'running':
      return '运行中';
    case 'queued':
    case 'pending':
      return '排队中';
    default:
      return status || '未知';
  }
}

/** 信源 tier → 色调 */
export function tierTone(tier?: string): BadgeTone {
  switch ((tier || '').toUpperCase()) {
    case 'T1':
      return 'green';
    case 'T2':
      return 'blue';
    case 'T3':
      return 'amber';
    case 'T4':
      return 'gray';
    default:
      return 'gray';
  }
}

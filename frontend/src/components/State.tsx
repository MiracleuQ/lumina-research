import type { ReactNode } from 'react';
import type { BadgeTone } from './Badge';

export function Loading({ text = '加载中…' }: { text?: string }) {
  return (
    <div className="state-block">
      <span className="spinner" />
      <span>{text}</span>
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="state-block state-error">
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.6">
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7.5v5.5M12 16.2v.3" strokeLinecap="round" />
      </svg>
      <span>{message}</span>
      {onRetry && (
        <button className="btn btn-ghost btn-sm" onClick={onRetry}>
          重试
        </button>
      )}
    </div>
  );
}

export function Empty({ text = '暂无数据' }: { text?: string }) {
  return (
    <div className="state-block state-empty">
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.5">
        <rect x="4" y="5" width="16" height="14" rx="2" />
        <path d="M4 10h16" />
      </svg>
      <span>{text}</span>
    </div>
  );
}

/** 行内错误条 */
export function InlineError({ message }: { message: string }) {
  return <div className="inline-error">{message}</div>;
}

export function PageHeader({
  title,
  desc,
  right,
}: {
  title: string;
  desc: string;
  right?: ReactNode;
}) {
  return (
    <header className="page-header">
      <div>
        <h1>{title}</h1>
        <p>{desc}</p>
      </div>
      {right && <div className="page-actions">{right}</div>}
    </header>
  );
}

export function SectionTitle({ title, extra }: { title: string; extra?: ReactNode }) {
  return (
    <div className="section-title">
      <h2>{title}</h2>
      {extra}
    </div>
  );
}

export function Tag({ tone = 'gray', children }: { tone?: BadgeTone; children: ReactNode }) {
  return <span className={`tag tag-${tone}`}>{children}</span>;
}

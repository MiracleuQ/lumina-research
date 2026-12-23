import type { ReactNode } from 'react';
import { NavLink } from 'react-router-dom';

interface NavItem {
  to: string;
  label: string;
  desc: string;
  icon: ReactNode;
}

const ICON = { stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', fill: 'none' } as const;

const items: NavItem[] = [
  {
    to: '/',
    label: 'Dashboard 概览',
    desc: '全局质量与飞轮健康度',
    icon: (
      <svg viewBox="0 0 24 24" width="18" height="18" {...ICON}>
        <rect x="3" y="3" width="7" height="8" rx="1.5" />
        <rect x="14" y="3" width="7" height="5" rx="1.5" />
        <rect x="14" y="11" width="7" height="10" rx="1.5" />
        <rect x="3" y="14" width="7" height="7" rx="1.5" />
      </svg>
    ),
  },
  {
    to: '/research',
    label: '研究工作台',
    desc: 'Agent 运行时 · 报告与轨迹',
    icon: (
      <svg viewBox="0 0 24 24" width="18" height="18" {...ICON}>
        <circle cx="11" cy="11" r="6.5" />
        <path d="M16 16l4.5 4.5" />
        <path d="M8.5 11h5M11 8.5v5" />
      </svg>
    ),
  },
  {
    to: '/redteam',
    label: '红队攻防',
    desc: '注入攻击与护栏拦截',
    icon: (
      <svg viewBox="0 0 24 24" width="18" height="18" {...ICON}>
        <path d="M12 3l7 3v5.5c0 4.2-2.9 7.7-7 9.5-4.1-1.8-7-5.3-7-9.5V6l7-3z" />
        <path d="M9.5 12l1.8 1.8L15 10" />
      </svg>
    ),
  },
  {
    to: '/data',
    label: '数据中台',
    desc: '轨迹 · 信源库 · 数据集',
    icon: (
      <svg viewBox="0 0 24 24" width="18" height="18" {...ICON}>
        <ellipse cx="12" cy="6" rx="7" ry="3" />
        <path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6" />
        <path d="M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6" />
      </svg>
    ),
  },
  {
    to: '/eval',
    label: '评测中台',
    desc: 'GRS 指标 · 评测报告',
    icon: (
      <svg viewBox="0 0 24 24" width="18" height="18" {...ICON}>
        <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
      </svg>
    ),
  },
  {
    to: '/loop',
    label: '数据飞轮',
    desc: 'bad case 回流与资产化',
    icon: (
      <svg viewBox="0 0 24 24" width="18" height="18" {...ICON}>
        <path d="M20 12a8 8 0 1 1-2.6-5.9" />
        <path d="M20 4v5h-5" />
      </svg>
    ),
  },
  {
    to: '/annotation',
    label: '标注工作台',
    desc: '人工标注 · 双标注一致率',
    icon: (
      <svg viewBox="0 0 24 24" width="18" height="18" {...ICON}>
        <path d="M9 12l2 2 4-4" />
        <path d="M5 19H19a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2" />
        <path d="M12 17V9M9 13l3 3M15 13l-3 3" />
      </svg>
    ),
  },
  {
    to: '/snapshot',
    label: '证据快照',
    desc: '证据原文快照 + SHA-256 指纹',
    icon: (
      <svg viewBox="0 0 24 24" width="18" height="18" {...ICON}>
        <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
        <path d="M7 7l10 10" />
        <circle cx="12" cy="12" r="1" />
      </svg>
    ),
  },
];

function Lighthouse() {
  return (
    <svg viewBox="0 0 48 48" width="34" height="34" aria-hidden="true">
      <defs>
        <linearGradient id="beam" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.85" />
          <stop offset="100%" stopColor="#22d3ee" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="tower" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#e2f6fb" />
          <stop offset="100%" stopColor="#7dd3fc" />
        </linearGradient>
      </defs>
      {/* 光束 */}
      <path d="M26 12 L46 4 L46 22 Z" fill="url(#beam)" />
      <path d="M22 12 L2 6 L2 20 Z" fill="url(#beam)" opacity="0.45" />
      {/* 塔身 */}
      <path d="M17 42 L20 16 H28 L31 42 Z" fill="url(#tower)" />
      <path d="M17 42 H31" stroke="#0a0e1a" strokeWidth="2" />
      <rect x="19" y="8" width="10" height="8" rx="1.5" fill="#f59e0b" />
      <path d="M20 8 L24 4 L28 8 Z" fill="#f59e0b" />
      <circle cx="24" cy="12" r="2" fill="#0a0e1a" />
      {/* 海浪 */}
      <path d="M6 45 q4 -3 8 0 t8 0 t8 0 t8 0" stroke="#22d3ee" strokeOpacity="0.5" strokeWidth="1.6" fill="none" strokeLinecap="round" />
    </svg>
  );
}

export default function Sidebar() {
  return (
    <aside className="sidebar">
      <div className="brand">
        <Lighthouse />
        <div className="brand-text">
          <strong>Lumina Research</strong>
          <span>带证据链的深度研究平台</span>
        </div>
      </div>

      <nav className="nav">
        {items.map((it) => (
          <NavLink
            key={it.to}
            to={it.to}
            end={it.to === '/'}
            className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
          >
            <span className="nav-icon">{it.icon}</span>
            <span className="nav-body">
              <span className="nav-label">{it.label}</span>
              <span className="nav-desc">{it.desc}</span>
            </span>
          </NavLink>
        ))}
      </nav>

      <div className="sidebar-foot">
        <div className="foot-row">
          <span className="dot dot-green" />
          <span>Mock Provider · 就绪</span>
        </div>
        <div className="foot-meta">v1.0 · 证据链 · 红队防线 · 数据飞轮</div>
      </div>
    </aside>
  );
}

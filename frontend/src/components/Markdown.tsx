import type { ReactNode } from 'react';

/**
 * 极简 Markdown 渲染器（零第三方依赖）。
 * 支持：# ~ #### 标题、- / * 列表、1. 有序列表、> 引用、
 * **粗体**、*斜体*、`行内代码`、[n] 引用角标、--- 分隔线。
 */

const INLINE_RE = /(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`]+`|\[\d{1,3}\])/g;

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const parts = text.split(INLINE_RE);
  return parts.filter(Boolean).map((part, i) => {
    const key = `${keyPrefix}-${i}`;
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return <strong key={key}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return <em key={key}>{part.slice(1, -1)}</em>;
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code key={key} className="md-code">
          {part.slice(1, -1)}
        </code>
      );
    }
    if (/^\[\d{1,3}\]$/.test(part)) {
      return (
        <sup key={key} className="md-cite">
          {part.slice(1, -1)}
        </sup>
      );
    }
    return <span key={key}>{part}</span>;
  });
}

type Block =
  | { kind: 'h'; level: number; text: string }
  | { kind: 'p'; text: string }
  | { kind: 'ul'; items: string[] }
  | { kind: 'ol'; items: string[] }
  | { kind: 'quote'; text: string }
  | { kind: 'hr' };

function parse(src: string): Block[] {
  const blocks: Block[] = [];
  const lines = src.replace(/\r\n/g, '\n').split('\n');
  let list: { kind: 'ul' | 'ol'; items: string[] } | null = null;

  const flush = () => {
    if (list) {
      blocks.push({ kind: list.kind, items: list.items });
      list = null;
    }
  };

  for (const raw of lines) {
    const line = raw.trimEnd();
    const trimmed = line.trim();

    if (!trimmed) {
      flush();
      continue;
    }

    const h = /^(#{1,4})\s+(.*)$/.exec(trimmed);
    if (h) {
      flush();
      blocks.push({ kind: 'h', level: h[1].length, text: h[2] });
      continue;
    }

    if (/^(-{3,}|\*{3,})$/.test(trimmed)) {
      flush();
      blocks.push({ kind: 'hr' });
      continue;
    }

    const ul = /^[-*]\s+(.*)$/.exec(trimmed);
    if (ul) {
      if (!list || list.kind !== 'ul') {
        flush();
        list = { kind: 'ul', items: [] };
      }
      list.items.push(ul[1]);
      continue;
    }

    const ol = /^\d+[.)]\s+(.*)$/.exec(trimmed);
    if (ol) {
      if (!list || list.kind !== 'ol') {
        flush();
        list = { kind: 'ol', items: [] };
      }
      list.items.push(ol[1]);
      continue;
    }

    if (trimmed.startsWith('>')) {
      flush();
      blocks.push({ kind: 'quote', text: trimmed.replace(/^>\s?/, '') });
      continue;
    }

    flush();
    const last = blocks[blocks.length - 1];
    if (last && last.kind === 'p') {
      last.text += ' ' + trimmed;
    } else {
      blocks.push({ kind: 'p', text: trimmed });
    }
  }
  flush();
  return blocks;
}

export default function Markdown({ source }: { source: string }) {
  if (!source || !source.trim()) {
    return <div className="md-empty">暂无报告内容</div>;
  }

  const blocks = parse(source);

  return (
    <div className="md">
      {blocks.map((b, i) => {
        const key = `b-${i}`;
        switch (b.kind) {
          case 'h':
            return (
              <div key={key} className={`md-h md-h${b.level}`}>
                {renderInline(b.text, key)}
              </div>
            );
          case 'ul':
            return (
              <ul key={key} className="md-ul">
                {b.items.map((it, j) => (
                  <li key={`${key}-${j}`}>{renderInline(it, `${key}-${j}`)}</li>
                ))}
              </ul>
            );
          case 'ol':
            return (
              <ol key={key} className="md-ol">
                {b.items.map((it, j) => (
                  <li key={`${key}-${j}`}>{renderInline(it, `${key}-${j}`)}</li>
                ))}
              </ol>
            );
          case 'quote':
            return (
              <blockquote key={key} className="md-quote">
                {renderInline(b.text, key)}
              </blockquote>
            );
          case 'hr':
            return <hr key={key} className="md-hr" />;
          default:
            return (
              <p key={key} className="md-p">
                {renderInline(b.text, key)}
              </p>
            );
        }
      })}
    </div>
  );
}

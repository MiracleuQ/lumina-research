import Badge, { type BadgeTone } from './Badge';

/** Provider 前缀 → 徽章色调：mock 灰、openai 青、其余蓝/紫 */
export function providerTone(provider?: string): BadgeTone {
  const p = (provider || '').toLowerCase();
  if (p.startsWith('mock')) return 'gray';
  if (p.startsWith('openai')) return 'cyan';
  if (p.startsWith('ollama') || p.startsWith('local') || p.startsWith('transformers')) return 'purple';
  if (p.startsWith('deepseek') || p.startsWith('anthropic') || p.startsWith('gemini')) return 'blue';
  return 'blue';
}

/** Provider 是否为真实 LLM（非 mock） */
export function isRealProvider(provider?: string): boolean {
  return !!provider && !provider.toLowerCase().startsWith('mock');
}

interface Props {
  provider?: string;
  /** 字段缺失时的兜底文案 */
  fallback?: string;
}

/**
 * Provider 归因徽章（CR-0009 ④）。
 * 例：mock:deterministic-v1（灰） / openai:deepseek-v4-pro（青）
 */
export default function ProviderBadge({ provider, fallback = '未标注 Provider' }: Props) {
  if (!provider) {
    return <Badge tone="gray">{fallback}</Badge>;
  }
  const idx = provider.indexOf(':');
  const kind = idx > 0 ? provider.slice(0, idx) : provider;
  const model = idx > 0 ? provider.slice(idx + 1) : '';

  return (
    <Badge tone={providerTone(provider)} className="provider-badge">
      <span className="prov-kind">{kind}</span>
      {model && <span className="prov-model">{model}</span>}
    </Badge>
  );
}

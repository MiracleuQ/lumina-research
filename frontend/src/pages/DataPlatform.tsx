import { Fragment, useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';
import type { Dataset, DatasetVersion, Source, TraceDetail, TraceListItem } from '../api/types';
import Badge, { tierTone } from '../components/Badge';
import { Empty, ErrorState, Loading, PageHeader, SectionTitle } from '../components/State';
import TraceTimeline from '../components/TraceTimeline';

type Tab = 'traces' | 'sources' | 'datasets';

const TABS: Array<{ key: Tab; label: string }> = [
  { key: 'traces', label: '轨迹 Traces' },
  { key: 'sources', label: '信源库 Sources' },
  { key: 'datasets', label: '数据集 Datasets' },
];

function splitClass(split?: string) {
  const s = (split || '').toLowerCase();
  if (s.includes('train')) return 'split-train';
  if (s.includes('eval')) return 'split-eval';
  return 'split-test';
}

export default function DataPlatform() {
  const [tab, setTab] = useState<Tab>('traces');

  const [traces, setTraces] = useState<TraceListItem[]>([]);
  const [tracesLoading, setTracesLoading] = useState(false);
  const [tracesError, setTracesError] = useState('');
  const [traceId, setTraceId] = useState<string | null>(null);
  const [traceDetail, setTraceDetail] = useState<TraceDetail | null>(null);
  const [traceDetailLoading, setTraceDetailLoading] = useState(false);

  const [sources, setSources] = useState<Source[]>([]);
  const [sourcesLoading, setSourcesLoading] = useState(false);
  const [sourcesError, setSourcesError] = useState('');

  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [datasetsLoading, setDatasetsLoading] = useState(false);
  const [datasetsError, setDatasetsError] = useState('');
  const [datasetId, setDatasetId] = useState<string | null>(null);
  const [versions, setVersions] = useState<DatasetVersion[]>([]);
  const [versionsLoading, setVersionsLoading] = useState(false);
  const [versionsError, setVersionsError] = useState('');

  const loadTraces = useCallback(async () => {
    setTracesLoading(true);
    setTracesError('');
    try {
      const res = await api.get<TraceListItem[] | { items: TraceListItem[] }>('/data/traces?limit=100');
      setTraces(Array.isArray(res) ? res : (res.items ?? []));
    } catch (e) {
      setTracesError(e instanceof Error ? e.message : '轨迹加载失败');
    } finally {
      setTracesLoading(false);
    }
  }, []);

  const loadSources = useCallback(async () => {
    setSourcesLoading(true);
    setSourcesError('');
    try {
      const res = await api.get<Source[] | { items: Source[] }>('/data/sources');
      setSources(Array.isArray(res) ? res : (res.items ?? []));
    } catch (e) {
      setSourcesError(e instanceof Error ? e.message : '信源库加载失败');
    } finally {
      setSourcesLoading(false);
    }
  }, []);

  const loadDatasets = useCallback(async () => {
    setDatasetsLoading(true);
    setDatasetsError('');
    try {
      const res = await api.get<Dataset[] | { items: Dataset[] }>('/data/datasets');
      setDatasets(Array.isArray(res) ? res : (res.items ?? []));
    } catch (e) {
      setDatasetsError(e instanceof Error ? e.message : '数据集加载失败');
    } finally {
      setDatasetsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (tab === 'traces' && traces.length === 0 && !tracesLoading) void loadTraces();
    if (tab === 'sources' && sources.length === 0 && !sourcesLoading) void loadSources();
    if (tab === 'datasets' && datasets.length === 0 && !datasetsLoading) void loadDatasets();
  }, [tab, traces.length, sources.length, datasets.length, tracesLoading, sourcesLoading, datasetsLoading, loadTraces, loadSources, loadDatasets]);

  const openTrace = async (id: string) => {
    if (traceId === id) {
      setTraceId(null);
      setTraceDetail(null);
      return;
    }
    setTraceId(id);
    setTraceDetail(null);
    setTraceDetailLoading(true);
    try {
      setTraceDetail(await api.get<TraceDetail>(`/data/traces/${id}`));
    } catch {
      setTraceDetail(null);
    } finally {
      setTraceDetailLoading(false);
    }
  };

  const openDataset = async (id: string) => {
    if (datasetId === id) {
      setDatasetId(null);
      setVersions([]);
      return;
    }
    setDatasetId(id);
    setVersions([]);
    setVersionsLoading(true);
    setVersionsError('');
    try {
      const res = await api.get<DatasetVersion[] | { items: DatasetVersion[] }>(
        `/data/datasets/${id}/versions`,
      );
      const arr = Array.isArray(res) ? res : (res.items ?? []);
      // 兜底：接口为空时回退到数据集内嵌的 versions 数组
      if (arr.length > 0) {
        setVersions(arr);
      } else {
        const embedded = datasets.find((d) => d.id === id)?.versions;
        setVersions(Array.isArray(embedded) ? embedded : []);
      }
    } catch (e) {
      const embedded = datasets.find((d) => d.id === id)?.versions;
      if (Array.isArray(embedded) && embedded.length > 0) {
        setVersions(embedded);
      } else {
        setVersionsError(e instanceof Error ? e.message : '版本加载失败');
      }
    } finally {
      setVersionsLoading(false);
    }
  };

  return (
    <>
      <PageHeader
        title="数据中台"
        desc="模块二 · Lumina Data：轨迹接入与清洗、信源可信分级 T1–T4、数据集版本化与血缘——把生产轨迹变成可复现的数据资产。"
      />

      <div className="tabs">
        {TABS.map((t) => (
          <button
            key={t.key}
            className={`tab${tab === t.key ? ' active' : ''}`}
            onClick={() => setTab(t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'traces' && (
        <>
          <SectionTitle
            title="轨迹列表"
            extra={<span style={{ fontSize: 12, color: 'var(--muted)' }}>点击行查看步骤与清洗状态</span>}
          />
          <div className="card card-pad-0">
            {tracesLoading && <Loading text="加载轨迹…" />}
            {tracesError && <ErrorState message={tracesError} onRetry={() => void loadTraces()} />}
            {!tracesLoading && !tracesError && traces.length === 0 && <Empty text="暂无轨迹数据" />}
            {!tracesLoading && !tracesError && traces.length > 0 && (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>轨迹 ID</th>
                      <th>问题</th>
                      <th>深度</th>
                      <th>步骤数</th>
                      <th>GRS</th>
                      <th>状态</th>
                      <th>时间</th>
                    </tr>
                  </thead>
                  <tbody>
                    {traces.map((t) => (
                      <Fragment key={t.id}>
                        <tr
                          className={`clickable${traceId === t.id ? ' selected' : ''}`}
                          onClick={() => void openTrace(t.id)}
                        >
                          <td className="mono primary">{t.id}</td>
                          <td>
                            <span className="truncate" title={t.question}>
                              {t.question ?? '—'}
                            </span>
                          </td>
                          <td>
                            {t.depth ? <span className="tag tag-cyan">{t.depth}</span> : '—'}
                            {t.kind && <div className="task-sub">{t.kind}</div>}
                          </td>
                          {/* 契约：data/traces 列表项 steps 是数字（步骤数） */}
                          <td className="mono">{t.steps ?? 0}</td>
                          <td>
                            {typeof t.grs === 'number' ? (
                              <Badge tone={t.grs >= 0.8 ? 'green' : 'amber'}>{t.grs.toFixed(3)}</Badge>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td>
                            <Badge tone={t.status === 'completed' || t.status === 'finished' ? 'green' : t.status === 'running' ? 'cyan' : 'gray'}>
                              {t.status ?? '已入库'}
                            </Badge>
                          </td>
                          <td className="mono">{t.created_at ?? '—'}</td>
                        </tr>
                        {traceId === t.id && (
                          <tr>
                            <td colSpan={7} style={{ padding: 0 }}>
                              <div className="detail-panel">
                                {traceDetailLoading ? (
                                  <Loading text="加载轨迹详情…" />
                                ) : traceDetail?.steps ? (
                                  <>
                                    {traceDetail.clean_status && (
                                      <div style={{ marginBottom: 12 }}>
                                        <Badge tone="green">清洗状态：{traceDetail.clean_status}</Badge>
                                      </div>
                                    )}
                                    <TraceTimeline trace={{ ...traceDetail, steps: traceDetail.steps }} />
                                  </>
                                ) : (
                                  <Empty text="轨迹详情不可用（可能未同步步骤）" />
                                )}
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {tab === 'sources' && (
        <>
          <SectionTitle
            title="信源库"
            extra={
              <div className="legend">
                <span>T1 官方一手</span>
                <span>T2 权威媒体</span>
                <span>T3 一般站点</span>
                <span>T4 未验证聚合</span>
              </div>
            }
          />
          <div className="card card-pad-0">
            {sourcesLoading && <Loading text="加载信源库…" />}
            {sourcesError && <ErrorState message={sourcesError} onRetry={() => void loadSources()} />}
            {!sourcesLoading && !sourcesError && sources.length === 0 && <Empty text="信源库为空" />}
            {!sourcesLoading && !sourcesError && sources.length > 0 && (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>分级</th>
                      <th>信源</th>
                      <th>领域 Domain</th>
                      <th>快照指纹</th>
                      <th>URL</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sources.map((s) => (
                      <tr key={s.id}>
                        <td>
                          <span className={`tier-badge tier-${(s.tier || 'T4').toUpperCase()}`}>
                            {(s.tier || 'T4').toUpperCase()}
                          </span>
                        </td>
                        <td className="primary">
                          {s.title ?? s.name ?? s.id}
                          <div className="task-sub mono">{s.id}</div>
                        </td>
                        <td>
                          {s.domain ? <Badge tone={tierTone('T2')}>{s.domain}</Badge> : '—'}
                        </td>
                        <td className="mono">
                          <span className="truncate" style={{ maxWidth: 160 }} title={s.snapshot_hash}>
                            {s.snapshot_hash ?? '—'}
                          </span>
                        </td>
                        <td>
                          <span className="truncate" style={{ maxWidth: 260 }} title={s.url}>
                            {s.url ?? '—'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {tab === 'datasets' && (
        <>
          <SectionTitle
            title="数据集与版本血缘"
            extra={<span style={{ fontSize: 12, color: 'var(--muted)' }}>数据集不可变，新版本血缘指向父版本</span>}
          />
          <div className="grid grid-auto">
            {datasetsLoading && <Loading text="加载数据集…" />}
            {datasetsError && <ErrorState message={datasetsError} onRetry={() => void loadDatasets()} />}
            {!datasetsLoading && !datasetsError && datasets.length === 0 && (
              <Empty text="还没有数据集，可从 bad case 升级创建" />
            )}
            {!datasetsLoading &&
              !datasetsError &&
              datasets.map((d) => (
                <div
                  key={d.id}
                  className={`card hoverable${datasetId === d.id ? ' selected' : ''}`}
                  style={{ cursor: 'pointer' }}
                  onClick={() => void openDataset(d.id)}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'flex-start' }}>
                    <div>
                      <h4 style={{ fontSize: 15 }}>{d.name}</h4>
                      <div className="task-sub mono">{d.id}</div>
                    </div>
                    <Badge tone={datasetId === d.id ? 'cyan' : 'blue'}>
                      {d.versions?.length ?? 0} 版本
                    </Badge>
                  </div>
                  {d.description && (
                    <p style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 10, lineHeight: 1.6 }}>
                      {d.description}
                    </p>
                  )}
                  <div className="mc-go" style={{ marginTop: 12 }}>
                    {datasetId === d.id ? '收起版本 ▲' : '查看版本与血缘 ▼'}
                  </div>

                  {datasetId === d.id && (
                    <div style={{ marginTop: 14, borderTop: '1px solid var(--border)', paddingTop: 12 }} onClick={(e) => e.stopPropagation()}>
                      {versionsLoading && <Loading text="加载版本…" />}
                      {versionsError && <ErrorState message={versionsError} />}
                      {!versionsLoading && !versionsError && versions.length === 0 && (
                        <div className="state-block state-empty" style={{ padding: '16px 0' }}>
                          该数据集暂无版本
                        </div>
                      )}
                      {!versionsLoading && !versionsError && versions.length > 0 && (
                        <div className="table-wrap">
                          <table className="table">
                            <thead>
                              <tr>
                                <th>版本</th>
                                <th>血缘</th>
                                <th>Split</th>
                                <th>样本数</th>
                              </tr>
                            </thead>
                            <tbody>
                              {versions.map((v) => (
                                <tr key={v.id}>
                                  <td className="mono primary">
                                    {v.version ?? v.id}
                                    {v.note && <div className="task-sub">{v.note}</div>}
                                  </td>
                                  <td>
                                    <div className="lineage">
                                      <span className="lineage-node hl">v{v.version ?? v.id}</span>
                                      <span className="lineage-arrow">←</span>
                                      <span className="lineage-node">
                                        {v.parent_version_id ? `v${v.parent_version_id}` : '根版本'}
                                      </span>
                                    </div>
                                  </td>
                                  <td>
                                    {v.split ? (
                                      <span className={`split-badge ${splitClass(v.split)}`}>{v.split}</span>
                                    ) : (
                                      '—'
                                    )}
                                  </td>
                                  <td className="mono">{v.samples ?? 0}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
          </div>
        </>
      )}
    </>
  );
}

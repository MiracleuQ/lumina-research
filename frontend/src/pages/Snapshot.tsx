/**
 * 证据快照页面（FR-AR-008 / FR-DP-004，CR-0010）。
 *
 * 功能：
 * 1. 证据快照列表：查看已创建的快照（内容预览、SHA-256 指纹、子问题、verdict、时间）
 * 2. 创建快照：输入 evidence_id，将该证据原文做快照并生成指纹
 * 3. 指纹校验：点击“验证”重新计算哈希与存储的 hash 对比，防止链接腐烂 / 证据篡改
 */
import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';
import type { EvidenceSnapshot, SnapshotVerifyResult } from '../api/types';
import Badge from '../components/Badge';
import { Empty, ErrorState, Loading, PageHeader, SectionTitle } from '../components/State';

export default function Snapshot() {
  const [snapshots, setSnapshots] = useState<EvidenceSnapshot[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [evidenceId, setEvidenceId] = useState('');
  const [creating, setCreating] = useState(false);
  const [createMsg, setCreateMsg] = useState('');

  const [verifyId, setVerifyId] = useState<string | null>(null);
  const [verifyResult, setVerifyResult] = useState<SnapshotVerifyResult | null>(null);
  const [verifying, setVerifying] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get<EvidenceSnapshot[] | { items: EvidenceSnapshot[] }>('/data/snapshots');
      setSnapshots(Array.isArray(res) ? res : (res.items ?? []));
    } catch (e) {
      setError(e instanceof Error ? e.message : '快照加载失败');
    } finally {
      setLoading(false);
    }
  }, []);

  const createSnapshot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evidenceId.trim()) {
      setCreateMsg('请输入 Evidence ID');
      return;
    }
    setCreating(true);
    setCreateMsg('');
    try {
      await api.post('/data/snapshots', { evidence_id: evidenceId.trim() });
      setCreateMsg('快照创建成功 ✅');
      setEvidenceId('');
      void load();
    } catch (e) {
      setCreateMsg(e instanceof Error ? e.message : '创建失败');
    } finally {
      setCreating(false);
    }
  };

  const verify = async (id: string) => {
    setVerifyId(id);
    setVerifyResult(null);
    setVerifying(true);
    try {
      const res = await api.get<SnapshotVerifyResult>(`/data/snapshots/${id}/verify`);
      setVerifyResult(res);
    } catch (e) {
      setVerifyResult(null);
      // 静默处理，下方用 error 兜底
    } finally {
      setVerifying(false);
    }
  };

  useEffect(() => {
    void load();
  }, [load]);

  const verdictTone = (v?: string) => {
    if (v === 'accept') return 'green';
    if (v === 'reject') return 'red';
    return 'gray';
  };

  return (
    <>
      <PageHeader
        title="证据快照"
        desc="模块一·二 · FR-AR-008 / FR-DP-004：对检索到的证据原文做快照并生成 SHA-256 指纹，防止链接腐烂导致评测失真；支持指纹校验，确保评测时证据内容与原始命中时一致（CR-0010）。"
      />

      {/* 创建快照 */}
      <SectionTitle title="创建证据快照" />
      <div className="card card-pad-0">
        <form onSubmit={createSnapshot} style={{ display: 'flex', gap: 10, alignItems: 'end', flexWrap: 'wrap' }}>
          <div style={{ minWidth: 260 }}>
            <label style={{ display: 'block', fontSize: 12, color: 'var(--muted)', marginBottom: 4 }}>
              Evidence ID
            </label>
            <input
              className="input"
              value={evidenceId}
              onChange={(e) => setEvidenceId(e.target.value)}
              placeholder="如：ev_abc123"
              disabled={creating}
            />
          </div>
          <div style={{ color: 'var(--muted)', fontSize: 11.5, marginBottom: 6 }}>
            从数据中台的 evidences 表选取一条证据，存储其原文片段与 SHA-256 指纹。
          </div>
          <button className="btn btn-primary" disabled={creating || !evidenceId.trim()}>
            {creating ? '快照中…' : '创建快照'}
          </button>
          {createMsg && <div style={{ marginLeft: 10, fontSize: 12.5 }}>{createMsg}</div>}
        </form>
      </div>

      {/* 快照列表 */}
      <SectionTitle title="快照列表与指纹校验" />
      <div className="card card-pad-0">
        {loading && <Loading text="加载快照列表…" />}
        {error && <ErrorState message={error} onRetry={() => void load()} />}
        {!loading && !error && snapshots.length === 0 && (
          <Empty text="暂无证据快照，创建第一个快照后将在此处显示" />
        )}
        {!loading && !error && snapshots.length > 0 && (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>快照 ID</th>
                  <th>证据 ID</th>
                  <th>子问题</th>
                  <th>Verdict</th>
                  <th>内容预览</th>
                  <th>SHA-256 指纹</th>
                  <th>校验</th>
                  <th>时间</th>
                </tr>
              </thead>
              <tbody>
                {snapshots.map((s) => (
                  <tr key={s.id}>
                    <td className="mono truncate" style={{ maxWidth: 130 }} title={s.id}>
                      {s.id}
                    </td>
                    <td className="mono truncate" style={{ maxWidth: 110 }} title={s.evidence_id}>
                      {s.evidence_id}
                    </td>
                    <td className="truncate" style={{ maxWidth: 150 }} title={s.subquestion}>
                      {s.subquestion ?? '—'}
                    </td>
                    <td>
                      <Badge tone={verdictTone(s.verdict)}>
                        {s.verdict ?? '—'}
                      </Badge>
                    </td>
                    <td className="truncate" style={{ maxWidth: 200 }} title={s.content_preview}>
                      {s.content_preview ?? '—'}
                    </td>
                    <td className="mono truncate" style={{ maxWidth: 150 }} title={s.hash}>
                      {s.hash ?? '—'}
                    </td>
                    <td>
                      {verifyId === s.id ? (
                        verifying ? <Loading text="校验中…" /> : <button className="btn btn-ghost btn-sm" onClick={() => verify(s.id)}>重试</button>
                      ) : (
                        <button
                          className="btn btn-ghost btn-sm"
                          onClick={() => verify(s.id)}
                          disabled={verifyResult ? verifyResult.id !== s.id : false}
                        >
                          {verifyResult?.id === s.id && verifyResult.match ? '已通过 ✅' : '验证指纹'}
                        </button>
                      )}
                    </td>
                    <td className="mono">{s.created_at ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 验证结果详情 */}
      {verifyResult && (
        <div className="card card-pad-0" style={{ marginTop: 16 }}>
          <SectionTitle title={`指纹校验：${verifyResult.id}`} />
          <div className="grid grid-auto" style={{ gap: 12, marginBottom: 12 }}>
            <div className="card" style={{ padding: 14, minWidth: 150 }}>
              <div style={{ fontSize: 12, color: 'var(--muted)' }}>存储指纹</div>
              <div className="mono truncate" style={{ maxWidth: 200 }} title={verifyResult.stored_hash}>
                {verifyResult.stored_hash}
              </div>
            </div>
            <div className="card" style={{ padding: 14, minWidth: 150 }}>
              <div style={{ fontSize: 12, color: 'var(--muted)' }}>当前重算指纹</div>
              <div className="mono truncate" style={{ maxWidth: 200 }} title={verifyResult.current_hash}>
                {verifyResult.current_hash}
              </div>
            </div>
            <div className="card" style={{ padding: 14, minWidth: 150 }}>
              <div style={{ fontSize: 12, color: 'var(--muted)' }}>校验结果</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {verifyResult.match ? (
                  <Badge tone="green">指纹匹配 ✅ 内容未篡改</Badge>
                ) : (
                  <Badge tone="red">指纹不匹配 ❌ 内容已变更</Badge>
                )}
              </div>
            </div>
            <div className="card" style={{ padding: 14, minWidth: 150 }}>
              <div style={{ fontSize: 12, color: 'var(--muted)' }}>内容长度</div>
              <div style={{ fontSize: 20, fontWeight: 600 }}>{verifyResult.content_len}</div>
            </div>
          </div>
          <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>
            校验原理：重新对快照中存储的证据原文计算 SHA-256，与创建时写入的 hash 逐字节比对。不匹配意味着
            证据内容在存储后发生了变更（链接腐烂或篡改），该快照不应作为评测金标。
          </div>
        </div>
      )}
    </>
  );
}

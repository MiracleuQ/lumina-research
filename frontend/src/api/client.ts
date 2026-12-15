import type { ApiEnvelope } from './types';

/**
 * 统一 fetch 封装。
 * - 基址走同源 /api（vite proxy 转发到 http://localhost:8000）
 * - 所有响应包裹 {code, data, msg}，code !== 0 时抛出 ApiError(msg)
 */
export const API_BASE = '/api';

export class ApiError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
    this.name = 'ApiError';
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      headers: { 'Content-Type': 'application/json' },
      ...init,
    });
  } catch {
    throw new ApiError('无法连接后端服务，请确认已启动 http://localhost:8000');
  }

  if (!res.ok) {
    throw new ApiError(`请求失败：HTTP ${res.status}`, res.status);
  }

  let body: ApiEnvelope<T>;
  try {
    body = (await res.json()) as ApiEnvelope<T>;
  } catch {
    throw new ApiError('响应不是合法的 JSON');
  }

  if (body.code !== 0) {
    throw new ApiError(body.msg || `接口错误（code=${body.code}）`);
  }
  return body.data;
}

export const api = {
  get: <T>(path: string): Promise<T> => request<T>(path),
  post: <T>(path: string, payload?: unknown): Promise<T> =>
    request<T>(path, {
      method: 'POST',
      body: JSON.stringify(payload ?? {}),
    }),
};

/** 从可能的多种字段名中取第一个非空值（后端字段命名兜底） */
export function pick<T>(obj: object | undefined | null, ...keys: string[]): T | undefined {
  if (!obj) return undefined;
  const rec = obj as Record<string, unknown>;
  for (const k of keys) {
    const v = rec[k];
    if (v !== undefined && v !== null && v !== '') return v as T;
  }
  return undefined;
}

/** 数值兜底 */
export function num(v: unknown, fallback = 0): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

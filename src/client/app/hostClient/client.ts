/**
 * Shared transport primitives for the Host bridge: the typed error class, the
 * API base path, and a defensive `apiFetch` used by every domain module.
 */

export class HostError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message)
    this.name = 'HostError'
  }
}

export const BASE = '/api/paipiange'

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${BASE}${path}`, {
      ...init,
      headers: init?.body instanceof FormData ? init.headers : { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    })
  } catch (cause) {
    throw new HostError(`无法连接到本地服务: ${cause instanceof Error ? cause.message : String(cause)}`, 0)
  }
  if (!response.ok) {
    const contentType = response.headers.get('content-type') ?? ''
    const body = (contentType.includes('json') ? await response.json().catch(() => null) : null) as {
      error?: string
      code?: string
      details?: Record<string, unknown>
    } | null
    const fallback = contentType.includes('json')
      ? `请求失败 (HTTP ${response.status})`
      : '本地服务响应异常（可能插件 Host 未启用）。请确认已通过 Harness 打开本插件。'
    throw new HostError(
      body?.error ?? fallback,
      response.status,
      typeof body?.code === 'string' ? body.code : undefined,
      body?.details && typeof body.details === 'object' ? body.details : undefined,
    )
  }
  const contentType = response.headers.get('content-type') ?? ''
  const text = await response.text()
  if (!contentType.includes('json')) {
    // 开发预览（未挂载 Host）或代理返回了 HTML 页面等非 JSON 内容。
    throw new HostError('本地服务响应异常（可能插件 Host 未启用）。请确认已通过 Harness 打开本插件。', response.status)
  }
  try {
    return JSON.parse(text) as T
  } catch {
    throw new HostError('本地服务返回了无法识别的响应（可能插件 Host 未启用）。', response.status)
  }
}

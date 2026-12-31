import { randomUUID } from 'node:crypto'
import type { MuseAccount } from '../../shared/diehao'

export class BatchError extends Error {}
export class TaskUnavailableError extends BatchError {}

const endpoint = 'http://127.0.0.1:19732/mcp'

export function parseMcpKey(input: string) {
  let key = input.trim()
  if (key.startsWith('{')) {
    try {
      const config = JSON.parse(key)?.mcpServers?.['diehao-desktop']
      if (config?.type !== 'http' || config.url !== endpoint) throw new Error()
      key = config.headers.Authorization.match(/^Bearer (\S+)$/)[1]
    } catch {
      throw new BatchError('配置无效，请在叠号开启并保存 19732 端口的 MCP 服务后重新复制配置。')
    }
  }
  if (!/^[\x21-\x7e]{8,1024}$/.test(key) || key.startsWith('dh-gw-')) throw new BatchError('请使用 MCP 扩展中的密钥，不要填入网关 Key。')
  return key
}

interface Reply {
  accounts?: {
    provider_id: string; auth_state: string; account_uuid: string; capabilities: string[]
    alias?: string; quota_percent?: number
  }[]
  task_id?: string
  account?: { provider_id: string; account_uuid: string }
  status?: string
  content?: string
  media?: { kind?: string; mime_type?: string; local_path?: string; url?: string; size_bytes?: number }[]
}

export function museDownloadUrl(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > 4096 || !/^https:\/\/muse\.ai\/files\/(?:[\w.-]+\/)*[\w.-]+\.mp4(?:\?[\w.%~=&+-]+)?$/i.test(value)) return
  const url = new URL(value)
  if (url.pathname.startsWith('/files/') && !value.split('/').includes('..')) return url.href
}

export class DiehaoMcp {
  constructor(private readonly key: string) {}

  private async call(name: 'diehao_list_accounts' | 'diehao_start_task' | 'diehao_get_task', args: Record<string, unknown>): Promise<Reply> {
    if (!this.key) throw new BatchError('请先填写叠号 MCP 密钥并连接，不是 API 网关密钥。')
    const id = randomUUID()
    try {
      const res = await fetch(endpoint, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(name === 'diehao_start_task' || args.sync_remote ? 60000 : 15000),
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.key}` },
        body: JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } }),
      })
      if (res.status === 401 || res.status === 403) throw new BatchError('叠号认证失败，请检查 MCP 扩展的密钥。')
      if (!res.ok) throw new BatchError(`叠号 MCP 返回 HTTP ${res.status}，请检查本地服务。`)
      const rpc = await res.json()
      if (rpc.id === id && name === 'diehao_get_task' && (rpc.error || rpc.result?.isError)) {
        const text = typeof rpc.error?.message === 'string' ? rpc.error.message : Array.isArray(rpc.result?.content) ? rpc.result.content.map((c: { text?: string }) => c?.text ?? '').join(' ') : ''
        if (/未找到任务|task[^\n]*not found/i.test(text)) throw new TaskUnavailableError('叠号已找不到原任务，可能已重启或清理记录。请到 Muse 原会话下载并补录 MP4 或直链；不会重新提交。')
      }
      if (rpc.id !== id || rpc.error || !rpc.result || rpc.result.isError) throw new BatchError('叠号未确认请求，请检查叠号中的账号、任务和审批状态。')
      const reply = JSON.parse(rpc.result.content[0].text)
      if (!reply || typeof reply !== 'object') throw new BatchError('叠号返回格式异常。')
      return reply
    } catch (err) {
      if (err instanceof BatchError) throw err
      throw new BatchError('无法连接叠号，请到「MCP 扩展」开启并保存本地服务（端口 19732）。')
    }
  }

  async accounts(): Promise<MuseAccount[]> {
    const { accounts } = await this.call('diehao_list_accounts', { provider_id: 'muse', only_online: true })
    if (!Array.isArray(accounts)) throw new BatchError('未能读取叠号账号列表。')
    const found = new Map<string, MuseAccount>()
    for (const a of accounts) {
      if (a?.provider_id !== 'muse' || a.auth_state !== 'logged_in' || !Array.isArray(a.capabilities) || !a.capabilities.includes('video_gen')) continue
      const id = a.account_uuid
      if (typeof id !== 'string' || !id.trim()) continue
      const p = a.quota_percent
      const remaining = typeof p === 'number' && Number.isFinite(p) && p >= 0 && p <= 100 ? p : null
      found.set(id, { id, name: typeof a.alias === 'string' && a.alias.trim() ? a.alias : `Muse · ${id.slice(-6)}`, remaining })
    }
    return [...found.values()]
  }

  async start(account: string, prompt: string, files: string[]) {
    const res = await this.call('diehao_start_task', {
      provider_id: 'muse', account_uuid: account, prompt, attachment_paths: files,
    })
    if (typeof res.task_id !== 'string' || !res.task_id.trim() || res.status !== 'submitted' || res.account?.provider_id !== 'muse' || res.account.account_uuid !== account) {
      throw new BatchError('叠号未确认任务与账号的对应关系。')
    }
    return res.task_id
  }

  async query(account: string, taskId: string, syncRemote = false) {
    const res = await this.call('diehao_get_task', { task_id: taskId, sync_remote: syncRemote })
    if (res.task_id !== taskId || res.account?.provider_id !== 'muse' || res.account.account_uuid !== account) throw new BatchError('返回的任务或账号不一致，请在叠号核对。')
    const videos = (Array.isArray(res.media) ? res.media : []).filter(m => m && (m.kind === 'video' || m.mime_type === 'video/mp4')).map(m => ({
      path: typeof m.local_path === 'string' ? m.local_path : undefined,
      url: museDownloadUrl(m.url),
      size: typeof m.size_bytes === 'number' && Number.isSafeInteger(m.size_bytes) && m.size_bytes > 0 ? m.size_bytes : undefined,
    }))
    const links = typeof res.content === 'string' ? res.content.match(/https:\/\/muse\.ai\/files\/[^\s<>`"'()\[\]，。；！？]+/gi) : null
    const downloadUrl = links?.map(museDownloadUrl).find(Boolean) ?? videos.find(m => m.url)?.url
    return { status: res.status, videos, downloadUrl }
  }
}

export interface MuseAccount {
  id: string
  name: string
  remaining: number | null
}

export interface DiehaoAccountSettings {
  disabled: string[]
  removed: string[]
}

export type AccountAction = 'enableAccount' | 'disableAccount' | 'removeAccount' | 'undoRemoveAccount'

export type EpisodePhase = 'ready' | 'queued' | 'submitting' | 'polling' | 'waiting_media' | 'approval' | 'skipped' | 'review' | 'linked' | 'saved'

export interface Episode {
  id: string
  name: string
  images: string[]
  prompt: string
  phase: EpisodePhase
  account?: MuseAccount
  taskId?: string
  assetId?: string
  downloadUrl?: string
  mediaWaitUntil?: number
  localOnly?: boolean
  note?: string
  log: { phase: EpisodePhase; time: number; note?: string }[]
}

export interface EpisodeBatch {
  jobs: Episode[]
  automatic?: boolean
  scope?: string[]
  pauseReason?: string
  paused: boolean
  concurrency: number
  floor: number
}

export interface BatchRequest {
  automatic?: boolean
  scope: string[]
  assignments: { id: string; accountId: string }[]
  floor: number
  concurrency: number
  confirmed: boolean
}

export const episodeLabels: Record<EpisodePhase, string> = { ready: '待分配', queued: '排队中', submitting: '提交中', polling: '生成中', waiting_media: '等待成片', approval: '待审批', skipped: '已跳过', review: '待核对', linked: '仅有链接', saved: '已入库' }
export const outcomeLabels = { saved: '成功入库', linked: '仅有链接', skipped: '已跳过', review: '待核对', unsubmitted: '未提交', active: '执行中' }
export type EpisodeOutcome = keyof typeof outcomeLabels

export function episodeOutcome(j: Episode): EpisodeOutcome {
  if (j.assetId) return 'saved'
  if (j.phase === 'ready' || j.phase === 'queued') return 'unsubmitted'
  if (j.phase === 'saved') return 'review'
  if (j.phase === 'linked' || j.phase === 'skipped' || j.phase === 'review') return j.phase
  return 'active'
}

export function episodeDownloadName(j: Episode) {
  const name = j.name.replace(/\.zip$/i, '').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/[. ]+$/g, '').slice(0, 140) || 'episode'
  return `${name}-${j.id}.mp4`
}

export function episodeManifest(jobs: Episode[], pauseReason?: string, exports: Record<string, string> = {}) {
  return JSON.stringify({
    createdAt: new Date().toISOString(),
    notice: '仅供本地保存；直链可能含临时下载令牌，持链接者可下载，请勿公开。清单不包含 MP4 文件。',
    pauseReason,
    counts: Object.fromEntries(Object.keys(outcomeLabels).map(key => [key, jobs.filter(j => episodeOutcome(j) === key).length])),
    episodes: jobs.map(j => ({
      id: j.id, name: j.name, status: outcomeLabels[episodeOutcome(j)], phase: episodeLabels[j.phase], taskId: j.taskId,
      videoFile: j.assetId ? episodeDownloadName(j) : undefined, downloadUrl: j.downloadUrl,
      exportStatus: exports[j.id], note: j.note,
    })),
  }, null, 2)
}

export function eligibleAccounts(accounts: MuseAccount[], floor: number) {
  return accounts.filter(a => a.remaining !== null && a.remaining >= floor)
    .sort((a, b) => a.remaining! - b.remaining! || a.name.localeCompare(b.name, 'zh', { numeric: true }))
}

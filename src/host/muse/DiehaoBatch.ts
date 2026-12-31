import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { eligibleAccounts, type AccountAction, type BatchRequest, type DiehaoAccountSettings, type Episode, type EpisodeBatch, type MuseAccount } from '../../shared/diehao'
import type { SettingsRepository } from '../storage/SettingsRepository'
import type { AssetRepository } from '../storage/assetRepository'
import { resolvePrivatePath } from '../storage/paths'
import { BatchError, DiehaoMcp, TaskUnavailableError, museDownloadUrl, parseMcpKey } from './DiehaoMcp'
import { validateMuseVideoBuffer } from './MuseMediaService'
import { parseEpisode, readCachedMp4 } from './DiehaoEpisode'

const busy = (j: Episode) => ['submitting', 'polling', 'waiting_media', 'approval'].includes(j.phase)
const collecting = (j: Episode) => busy(j) || (j.phase === 'saved' && Boolean(j.mediaWaitUntil))
const unknown = '提交结果未知，请在叠号原账号核对，不会自动重发。'

export class DiehaoBatch {
  private batch: EpisodeBatch
  private blockedAccounts: MuseAccount[]
  private accountSettings: DiehaoAccountSettings
  private onlineAccounts?: MuseAccount[]
  private queueVersion = 0
  private stopped = false
  private tickRunning = false
  private timer?: ReturnType<typeof setTimeout>
  private readonly since = new Map<string, number>()
  private readonly failures = new Map<string, number>()
  private readonly nextSync = new Map<string, number>()

  constructor(
    private readonly settings: Pick<SettingsRepository, 'getDiehaoKey' | 'setDiehaoKey' | 'getDiehaoBatch' | 'setDiehaoBatch' | 'getDiehaoBlockedAccounts' | 'setDiehaoBlockedAccounts' | 'getDiehaoAccountSettings' | 'setDiehaoAccountSettings'>,
    private readonly assets: Pick<AssetRepository, 'save'>,
    private readonly root: string,
    private readonly cache = join(process.env.APPDATA || join(homedir(), 'AppData', 'Roaming'), 'com.ldjx.accountmanager', 'media_cache'),
  ) {
    this.batch = settings.getDiehaoBatch()
    this.accountSettings = settings.getDiehaoAccountSettings()
    this.blockedAccounts = settings.getDiehaoBlockedAccounts() ?? [...new Map(
      this.batch.jobs.filter(j => j.phase === 'skipped' && j.account).map(j => [j.account!.id, j.account!]),
    ).values()]
    settings.setDiehaoBlockedAccounts(this.blockedAccounts)
  }

  recover() {
    for (const j of this.batch.jobs) {
      if (j.phase === 'review' && j.note === '请在叠号重新授权该账号。') this.skipLogin(j)
      if (j.phase === 'submitting') this.review(j, unknown)
      if (j.phase === 'queued') {
        this.batch.paused = true
        this.batch.pauseReason ??= '重启后暂停新提交，请核对原批次后继续。'
      }
    }
    if (this.batch.jobs.length) this.persist()
    this.schedule()
  }

  dispose() {
    this.stopped = true
    clearTimeout(this.timer)
  }

  view() {
    return { ...this.batch, onlineAccounts: this.onlineAccounts, accountSettings: this.accountSettings, blockedAccounts: this.blockedAccounts, configured: Boolean(this.settings.getDiehaoKey()) }
  }

  async connect(input?: string) {
    const key = input ? parseMcpKey(input) : ''
    const accounts = await new DiehaoMcp(key || this.settings.getDiehaoKey()).accounts()
    if (key && this.batch.jobs.some(j => busy(j) || j.phase === 'queued')) throw new BatchError('批次执行或排队中，暂不能更换叠号配置。')
    if (key && !this.stopped) this.settings.setDiehaoKey(key)
    this.onlineAccounts = accounts
    return accounts
  }

  manageAccount(action: AccountAction, id: string) {
    if (this.stopped || this.batch.jobs.some(j => busy(j) || j.phase === 'queued')) throw new BatchError('请先结束批次或撤出队列，再管理账号。')
    if (!this.onlineAccounts?.some(a => a.id === id)) throw new BatchError('账号列表已变化，请刷新账号后再试。')
    const disabled = new Set(this.accountSettings.disabled)
    const removed = new Set(this.accountSettings.removed)
    if (removed.has(id) !== (action === 'undoRemoveAccount')) throw new BatchError('账号状态已变化，请刷新账号后再试。')
    switch (action) {
      case 'enableAccount':
        if (this.blockedAccounts.some(a => a.id === id)) throw new BatchError('请先在叠号重新登录并恢复使用。')
        disabled.delete(id)
        break
      case 'disableAccount': disabled.add(id); break
      case 'removeAccount': removed.add(id); break
      case 'undoRemoveAccount': removed.delete(id); break
    }
    const next = { disabled: [...disabled], removed: [...removed] }
    this.settings.setDiehaoAccountSettings(next)
    this.accountSettings = next
  }

  private excludedAccounts() {
    return new Set([...this.accountSettings.disabled, ...this.accountSettings.removed, ...this.blockedAccounts.map(a => a.id)])
  }

  async restoreAccount(id: string) {
    if (!this.blockedAccounts.some(a => a.id === id)) throw new BatchError('该账号不在需登录列表中，请刷新后核对。')
    if (this.batch.jobs.some(j => busy(j) || j.phase === 'queued')) throw new BatchError('请等待当前批次结束后恢复账号。')
    const accounts = await this.connect()
    if (this.stopped || this.batch.jobs.some(j => busy(j) || j.phase === 'queued')) throw new BatchError('批次状态已变化，请稍后重试。')
    if (!accounts.some(a => a.id === id)) throw new BatchError('账号尚未在线或未获得视频权限，请先在叠号重新登录。')
    this.blockedAccounts = this.blockedAccounts.filter(a => a.id !== id)
    this.settings.setDiehaoBlockedAccounts(this.blockedAccounts)
  }

  import(name: string, bytes: Buffer) {
    if (!/^.{1,180}\.zip$/i.test(name) || /[\\/:*?"<>|\x00-\x1f]/.test(name)) throw new BatchError('请使用有效的 ZIP 文件名。')
    const { id, prompt, images } = parseEpisode(bytes)
    const existing = this.batch.jobs.find(j => j.id === id)
    if (existing && existing.phase !== 'ready') return existing
    mkdirSync(resolvePrivatePath(this.root, `diehao/${id}`), { recursive: true })
    const job: Episode = { name, id, prompt, images: images.map(i => i.name.slice(7)), phase: 'ready', log: [] }
    this.paths(job).forEach((file, index) => writeFileSync(file, images[index].data))
    if (!existing) this.batch.jobs.push(job)
    this.persist()
    return existing ?? job
  }

  async start(input: BatchRequest) {
    if (input?.confirmed !== true) throw new BatchError('未收到生成指令，请点击「开始生成」。')
    const automatic = input.automatic === true
    if (!Array.isArray(input.scope) || !input.scope.length || !Array.isArray(input.assignments) || (automatic ? input.assignments.length !== 0 : !input.assignments.length)) {
      throw new BatchError('请选择待生成的剧集并检查分配模式。')
    }
    if (!Number.isInteger(input.floor) || input.floor < 1 || input.floor > 100) throw new BatchError('最低剩余请输入 1–100 的整数。')
    if (![1, 2, 3, 4].includes(input.concurrency)) throw new BatchError('同时生成请选择 1–4 集。')
    const online = await this.connect()
    const excluded = this.excludedAccounts()
    const accounts = eligibleAccounts(online, input.floor)
    if (this.stopped || this.batch.jobs.some(j => busy(j) || j.phase === 'queued')) throw new BatchError('已有批次在执行或暂停中，请先处理原批次。')
    const scope = new Set(input.scope)
    if (scope.size !== input.scope.length || input.scope.some(id => typeof id !== 'string' || !this.batch.jobs.some(j => j.id === id))) throw new BatchError('批次范围无效，请刷新后重试。')
    if (automatic) {
      const jobs = this.batch.jobs.filter(j => scope.has(j.id) && j.phase === 'ready')
      if (jobs.length !== input.scope.length) throw new BatchError('剧集已处理或重复，请刷新后重试。')
      const reserved = new Set(this.batch.jobs.filter(j => j.phase === 'review').map(j => j.account?.id))
      if (!accounts.some(a => !excluded.has(a.id) && !reserved.has(a.id))) throw new BatchError('没有达到下限的可用账号，请检查余额、登录或启用状态。')
      for (const j of jobs) Object.assign(j, { phase: 'queued', account: undefined, note: undefined })
    } else {
      this.assignManual(input, scope, online, accounts, excluded)
    }
    this.queueVersion++
    Object.assign(this.batch, { automatic, scope: [...scope], paused: false, pauseReason: undefined, floor: input.floor, concurrency: input.concurrency })
    this.persist()
    this.schedule()
  }

  private assignManual(input: BatchRequest, scope: Set<string>, online: MuseAccount[], accounts: MuseAccount[], excluded: Set<string>) {
    const used = new Set(this.batch.jobs.filter(j => j.phase !== 'skipped' && (scope.has(j.id) || j.phase === 'review')).map(j => j.account?.id))
    const ids = new Set<string>()
    const plan = input.assignments.map(row => {
      const job = this.batch.jobs.find(j => j.id === row?.id && j.phase === 'ready')
      const account = accounts.find(a => a.id === row?.accountId)
      if (!job || !scope.has(job.id) || ids.has(job.id)) throw new BatchError('剧集已处理或重复，请刷新后重试。')
      if (!row.accountId || excluded.has(row.accountId) || used.has(row.accountId) || (!account && online.some(a => a.id === row.accountId))) {
        throw new BatchError('账号重复、不可用或额度已变化，请刷新账号后重新分配。')
      }
      ids.add(job.id)
      used.add(row.accountId)
      return { job, account }
    })
    for (const { job, account } of plan) {
      if (account) Object.assign(job, { phase: 'queued', account, note: undefined })
      else this.reset(job, '已跳过：账号离线或需要重新登录，未提交。')
    }
  }

  attachResult(id: string, taskId: string, url: string, data?: Buffer) {
    const j = this.batch.jobs.find(job => job.id === id && job.taskId === taskId)
    if (!j || !['waiting_media', 'review', 'linked', 'saved', 'skipped'].includes(j.phase)) throw new BatchError('原任务状态已变化，请刷新后核对。')
    const link = museDownloadUrl(url)
    if (url && !link) throw new BatchError('请粘贴 Muse 文件存储的 HTTPS 视频直链（muse.ai/files/…mp4）。')
    if (!link && !data) throw new BatchError('请填写下载链接或选择已下载的 MP4。')
    if (data) {
      if (j.assetId) throw new BatchError('成片已入库，不能重复导入。')
      try { validateMuseVideoBuffer(data, 'video/mp4') } catch { throw new BatchError('文件不是有效的 MP4，请检查下载结果。') }
      this.saveVideo(j, data)
    }
    if (link) {
      j.downloadUrl = link
      if (j.assetId) j.mediaWaitUntil = undefined
    }
    j.phase = j.assetId ? 'saved' : j.phase === 'waiting_media' ? 'waiting_media' : 'linked'
    j.note = data ? '已手动导入原任务成片。' : j.phase === 'waiting_media' ? '已补录直链，继续等待原任务 MP4。' : '已补录原任务下载链接。'
    this.persist()
  }

  private saveVideo(j: Episode, data: Buffer) {
    const asset = this.assets.save({ kind: 'file', name: j.name.replace(/\.zip$/i, '.mp4'), mimeType: 'video/mp4', data })
    Object.assign(j, { phase: 'saved', assetId: asset.id, note: undefined, mediaWaitUntil: undefined })
    this.since.delete(j.id)
    try { rmSync(resolvePrivatePath(this.root, `diehao/${j.id}`), { recursive: true }) } catch { /* 已入库，清理失败不重提 */ }
  }

  control(action: 'pause' | 'resume' | 'clearQueue' | 'recheck' | 'release', id?: string) {
    if (action === 'pause' || action === 'resume') {
      this.batch.paused = action === 'pause'
      this.batch.pauseReason = this.batch.paused ? '已手动暂停新提交；原任务仍会继续查询和回收。' : undefined
      if (!this.batch.paused) for (const j of this.batch.jobs) if (j.phase === 'queued') j.note = undefined
    } else if (action === 'clearQueue') {
      this.queueVersion++
      for (const j of this.batch.jobs) if (j.phase === 'queued') this.reset(j, '已撤出队列，未提交。')
    } else {
      const j = this.batch.jobs.find(job => job.id === id && ['review', 'skipped', 'linked', 'saved'].includes(job.phase))
      if (!j) throw new BatchError('未找到待核对任务。')
      if (action === 'release' && (j.downloadUrl || j.assetId)) throw new BatchError('已有成片链接，不可重置重发。')
      if (this.batch.jobs.some(busy) || (!this.batch.paused && this.batch.jobs.some(job => job.phase === 'queued'))) {
        throw new BatchError('请先暂停提交并等待执行中的任务结束。')
      }
      if (action === 'recheck' && j.taskId && j.account) {
        j.phase = j.assetId ? 'saved' : 'polling'
        j.note = '仅同步原任务成片与直链，不会重新生成。'
        j.mediaWaitUntil = Date.now() + 10 * 60_000
        this.nextSync.delete(j.id)
        this.since.delete(j.id)
        this.failures.delete(j.id)
      } else if (action === 'release') {
        this.reset(j, '已人工核对未生成，重新分配后才会提交。')
      } else throw new BatchError('无法查询，请先在叠号核对。')
    }
    this.persist()
    this.schedule()
  }

  private reset(j: Episode, note: string) {
    Object.assign(j, { phase: 'ready', note, account: undefined, taskId: undefined, mediaWaitUntil: undefined })
    this.since.delete(j.id)
    this.failures.delete(j.id)
  }

  private skipLogin(j: Episode) {
    if (j.account && !this.blockedAccounts.some(a => a.id === j.account!.id)) {
      this.blockedAccounts.push(j.account)
      this.settings.setDiehaoBlockedAccounts(this.blockedAccounts)
    }
    j.phase = 'skipped'
    j.note = '账号需要重新登录，已停用并跳过，不会自动换号或重发。'
    j.mediaWaitUntil = undefined
    this.since.delete(j.id)
  }

  private review(j: Episode, note: string) {
    Object.assign(j, { phase: 'review', note, mediaWaitUntil: undefined })
    this.batch.paused = true
    this.batch.pauseReason = `${j.name}：${note}`
  }

  private paths(j: Episode) {
    return j.images.map(name => resolvePrivatePath(this.root, `diehao/${j.id}/${name}`))
  }

  private persist() {
    if (this.stopped) return
    for (const j of this.batch.jobs) {
      const last = j.log.at(-1)
      if (last?.phase === j.phase && last.note === j.note) continue
      j.log.push({ phase: j.phase, time: Date.now(), note: j.note })
      if (j.log.length > 40) j.log.shift()
    }
    this.settings.setDiehaoBatch(this.batch)
  }

  private schedule(delay = 0) {
    if (this.tickRunning || this.stopped) return
    clearTimeout(this.timer)
    if (!this.batch.jobs.some(j => collecting(j) || (!this.batch.paused && j.phase === 'queued'))) return
    this.timer = setTimeout(() => {
      void this.tick().catch(() => {
        this.batch.paused = true
        this.batch.pauseReason = '批次处理异常，已暂停新提交，请检查连接后核对原任务。'
        this.persist()
      })
    }, delay)
    this.timer.unref()
  }

  private async tick() {
    this.tickRunning = true
    try {
      const client = new DiehaoMcp(this.settings.getDiehaoKey())
      await Promise.all(this.batch.jobs.filter(collecting).map(j => this.poll(client, j)))
      if (this.stopped || this.batch.paused) return
      const slots = this.batch.concurrency - this.batch.jobs.filter(busy).length
      const pending = this.batch.jobs.filter(j => j.phase === 'queued')
      if (slots <= 0 || !pending.length) return
      if (this.batch.automatic) pending.sort((a, b) => a.name.localeCompare(b.name, 'zh', { numeric: true }))
      else pending.sort((a, b) => a.account!.remaining! - b.account!.remaining!)
      await this.dispatch(client, pending.slice(0, slots))
    } finally {
      this.tickRunning = false
      this.schedule(4000)
    }
  }

  private async dispatch(client: DiehaoMcp, jobs: Episode[]) {
    const version = this.queueVersion
    let accounts
    try {
      const online = await client.accounts()
      if (version !== this.queueVersion || this.stopped) return
      this.onlineAccounts = online
      accounts = eligibleAccounts(online, this.batch.floor)
    } catch {
      if (version !== this.queueVersion || this.stopped) return
      this.batch.paused = true
      this.batch.pauseReason = '无法复查额度，请检查叠号连接后继续。'
      for (const j of jobs) if (j.phase === 'queued') j.note = '无法复查额度，请检查连接后继续。'
      this.persist()
      return
    }
    if (this.stopped || this.batch.paused) return
    const excluded = this.excludedAccounts()
    for (const j of this.batch.jobs) {
      if (j.account && (busy(j) || j.phase === 'review')) excluded.add(j.account.id)
    }
    const free = accounts.filter(a => !excluded.has(a.id))
    if (this.batch.automatic && !free.length) {
      if (!this.batch.jobs.some(busy)) {
        this.batch.paused = true
        jobs[0].note = '没有达到下限的可用账号，已暂停。补充额度或登录后继续，或撤出队列再管理账号。'
        this.batch.pauseReason = jobs[0].note
        this.persist()
      }
      return
    }
    await Promise.all(jobs.map(async (j, i) => {
      if (j.phase !== 'queued') return
      const current = this.batch.automatic ? free[i] : free.find(a => a.id === j.account?.id)
      if (!current && this.batch.automatic) return
      if (!current) {
        this.reset(j, '已跳过：账号未启用、不可用或余额未达下限，未提交。')
        this.persist()
        return
      }
      try {
        const paths = this.paths(j)
        if (!paths.every(file => existsSync(file))) throw new Error()
        // 叠号补拉历史可能回退到最近一次对话，账号复用后不能用它补旧集。
        for (const previous of this.batch.jobs) {
          if (previous !== j && previous.account?.id === current.id && previous.taskId) previous.localOnly = true
        }
        Object.assign(j, { phase: 'submitting', account: current, note: undefined, localOnly: false })
        this.persist()
        const prompt = `剧集标识 ${j.id}\n请使用所附角色原图生成一条完整视频，遵循下列整集提示词：\n${j.prompt}\n\n交付要求：成片完成后，请在同一条回复中同时发送最终 MP4 附件和该文件的下载直链。使用 Muse 内置文件存储，任何拿到链接的人都能直接下载，无需登录、授权或提取码。请将真实的 HTTPS 直链单独写在一行纯文本里，并另起一行注明有效期。不使用第三方网盘，不要只给预览卡片或内部路径。若无法提供直链请如实说明，不要编造或重新生成。`
        const taskId = await client.start(current.id, prompt, paths)
        if (this.stopped) return
        Object.assign(j, { phase: 'polling', taskId })
      } catch {
        if (j.phase === 'queued') this.reset(j, '主图缺失，请重新导入。')
        else this.review(j, unknown)
      }
      this.persist()
    }))
  }

  private finishRecovery(j: Episode, note: string) {
    if (j.assetId || j.downloadUrl) Object.assign(j, { phase: j.assetId ? 'saved' : 'linked', mediaWaitUntil: undefined, note })
    else this.review(j, note)
    this.since.delete(j.id)
    this.nextSync.delete(j.id)
  }

  private async poll(client: DiehaoMcp, j: Episode) {
    if (j.mediaWaitUntil && Date.now() >= j.mediaWaitUntil) {
      this.finishRecovery(j, j.assetId
        ? 'MP4 已入库；补拉直链已达 10 分钟。可点击「同步原任务」或在原会话取得直链后补录，不会重新生成。'
        : j.downloadUrl
          ? '等待已结束，尚未收到本地 MP4。可通过直链下载后补录，或同步原任务。'
          : '等待成片已达 10 分钟，叠号仍未返回 MP4 或直链。请同步原任务或从原会话补录，不要重复生成。')
      this.persist()
      return
    }
    const since = this.since.get(j.id) ?? Date.now()
    this.since.set(j.id, since)
    const { phase, assetId, downloadUrl, mediaWaitUntil } = j
    const changed = () => this.stopped || !collecting(j) || phase !== j.phase || assetId !== j.assetId || downloadUrl !== j.downloadUrl || mediaWaitUntil !== j.mediaWaitUntil
    try {
      const localOnly = j.localOnly ?? this.batch.jobs.some(other => other !== j && other.taskId && other.account?.id === j.account?.id)
      const sync = !localOnly && Boolean(j.mediaWaitUntil) && Date.now() >= (this.nextSync.get(j.id) ?? 0)
      if (sync) this.nextSync.set(j.id, Date.now() + 30_000)
      const result = await client.query(j.account!.id, j.taskId!, sync)
      if (changed()) return
      this.failures.delete(j.id)
      if (result.status === 'done') {
        if (!j.downloadUrl && result.downloadUrl) j.downloadUrl = result.downloadUrl
        const deadline = j.mediaWaitUntil ?? Date.now() + 10 * 60_000
        if (!j.assetId) {
          for (const video of result.videos) {
            if (!video.path) continue
            let data: Buffer
            try { data = readCachedMp4(this.cache, video.path, video.size) } catch { continue }
            try {
              this.saveVideo(j, data)
              if (video.url && !downloadUrl) j.downloadUrl = video.url
            } catch {
              this.review(j, '未能保存成片，请检查磁盘空间后同步原任务；不会重新生成。')
              this.persist()
              return
            }
            break
          }
        }
        if (j.assetId && j.downloadUrl) {
          Object.assign(j, { phase: 'saved', mediaWaitUntil: undefined, note: undefined })
          this.nextSync.delete(j.id)
        } else {
          j.mediaWaitUntil = deadline
          j.phase = j.assetId ? 'saved' : 'waiting_media'
          j.note = localOnly ? '账号已有后续任务，仅复查原任务缓存以防串集；最多 10 分钟，也可从原会话下载后补录。'
            : j.assetId ? 'MP4 已入库，正在补拉原任务直链，最多 10 分钟。'
            : result.videos.some(v => v.path) ? '原任务已返回附件，但缓存尚未完整或未通过校验；继续同步，最多 10 分钟。'
              : j.downloadUrl ? '已收到直链，正在从原会话补拉 MP4，最多 10 分钟。'
                : '文字回复已结束，正在从原会话补拉晚到成片，最多 10 分钟。'
        }
      } else if (result.status === 'needs_auth') {
        this.skipLogin(j)
        if (j.assetId) Object.assign(j, { phase: 'saved', note: 'MP4 已保留；账号需重新登录后同步原任务以补拉直链。' })
      } else if (!j.mediaWaitUntil && Date.now() - since > 30 * 60_000) {
        this.review(j, '查询已超过 30 分钟，请核对后继续同步原任务。')
      } else if (result.status === 'waiting_approval') {
        j.phase = j.assetId ? 'saved' : j.mediaWaitUntil ? 'waiting_media' : 'approval'
        j.note = '原任务需要审批，请在叠号处理；已有成片保留，等待截止时间不变。'
      } else if (['pending', 'queued', 'sending', 'streaming'].includes(result.status ?? '')) {
        if (j.mediaWaitUntil) {
          j.phase = j.assetId ? 'saved' : 'waiting_media'
          j.note = '原任务仍在处理，继续同步成片与直链，截止时间不变。'
        } else {
          if (j.phase === 'polling' && !j.note) return
          j.phase = 'polling'
          j.note = undefined
        }
      } else {
        this.finishRecovery(j, '原任务状态异常，请在叠号原会话检查；可补录已有 MP4 或直链，不会重新生成。')
      }
    } catch (err) {
      if (changed()) return
      if (err instanceof TaskUnavailableError) {
        this.finishRecovery(j, err.message)
        this.persist()
        return
      }
      const n = (this.failures.get(j.id) ?? 0) + 1
      this.failures.set(j.id, n)
      if (n < 3) j.note = '查询中断，正在重连原任务…'
      else this.finishRecovery(j, '原任务同步失败，请检查叠号连接、版本与任务记录，再点击「同步原任务」或补录已有结果。')
    }
    this.persist()
  }
}

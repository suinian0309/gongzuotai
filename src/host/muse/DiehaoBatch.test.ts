import { mkdtempSync, mkdirSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, afterEach, it, expect, vi } from 'vitest'
import { eligibleAccounts, episodeOutcome, episodeManifest, episodeDownloadName, type Episode } from '../../shared/diehao'
import { episodeArchives } from '../../client/app/museStudio/episodeArchives'
import { buildStoredZip } from '../comicgen/StyleImporter'
import { registerDiehaoRoutes } from '../api/routes/diehao'
import { PaipiangeDatabase } from '../storage/database'
import { SettingsRepository } from '../storage/SettingsRepository'
import { AssetRepository } from '../storage/assetRepository'
import { DiehaoBatch } from './DiehaoBatch'
import { parseEpisode, readCachedMp4 } from './DiehaoEpisode'

const png = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010804000000b51c0c020000000b4944415478da6364f80f00010501012718e3660000000049454e44ae426082', 'hex')
const mp4 = Buffer.concat([Buffer.from('0000001866747970', 'hex'), Buffer.from('isom0000isommp42'), Buffer.from('000000096d6f6f7600000000096d64617400', 'hex')])
const ref = 'assets/01-role-original.png'
function zip(label: string, image = ref, data = png) {
  return Buffer.from(buildStoredZip([
    { name: 'prompts/all-in-one-prompts.md', data: Buffer.from(`${label} ${ref} ${ref}`) },
    { name: image, data }, { name: 'assets/03-cover.png', data: png },
  ]))
}
function account(id: string, remaining: number | null) {
  return { account_uuid: id, provider_id: 'muse', auth_state: 'logged_in', quota_percent: remaining, capabilities: ['video_gen'], alias: id }
}
let root: string, cache: string, db: PaipiangeDatabase, settings: SettingsRepository, assets: AssetRepository, service: DiehaoBatch
let accounts: ReturnType<typeof account>[]
let status: string
let reply: { content?: string; media?: { kind: string; url?: string; local_path?: string }[] }
let starts: string[]
let disconnect: string
const route = new Map<string, (r: Request) => Response | Promise<Response>>()
const api = '/api/paipiange.muse.diehao'
function request(body?: unknown) {
  return route.get(api)!(new Request(`http://localhost${api}`, body ? { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } } : {}))
}
function restart() {
  service?.dispose()
  service = new DiehaoBatch(settings, assets, root, cache)
  registerDiehaoRoutes(service, (path, _, fn) => route.set(path, fn))
  service.recover()
}
function plan(names = ['B', 'A', 'C']) {
  const assignments = names.map((accountId, i) => ({ accountId, id: service.import(`${i}.zip`, zip(String(i))).id }))
  return { assignments, scope: assignments.map(a => a.id), floor: 20, concurrency: 2, confirmed: true }
}

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'pa-diehao-'))
  cache = join(root, 'media_cache')
  mkdirSync(cache)
  db = await PaipiangeDatabase.open({ dataRoot: root, seedBuiltin: false })
  assets = new AssetRepository(db.db, db.paths)
  settings = new SettingsRepository(db.db)
  settings.setDiehaoKey('test-only')
  accounts = [account('A', 20), account('B', 80), account('C', 44), account('D', null), account('E', 10)]
  status = 'streaming'
  reply = {}
  starts = []
  disconnect = ''
  vi.useFakeTimers()
  vi.stubGlobal('fetch', vi.fn(async (url, init) => {
    expect(url).toBe('http://127.0.0.1:19732/mcp')
    expect(init.redirect).toBe('error')
    const { id, params: { name, arguments: args } } = JSON.parse(init.body)
    const uid = args.account_uuid ?? args.task_id?.slice(2)
    if (name === 'diehao_start_task') {
      starts.push(uid)
      expect(settings.getDiehaoBatch().jobs.some(j => j.phase === 'submitting' && j.account?.id === uid)).toBe(true)
      expect(args.attachment_paths).toHaveLength(1)
      expect(existsSync(args.attachment_paths[0])).toBe(true)
    }
    if (name === disconnect) throw new Error('模拟断线')
    const data = name === 'diehao_list_accounts' ? { accounts } : {
      account: { provider_id: 'muse', account_uuid: uid }, task_id: `t-${uid}`,
      status: name === 'diehao_start_task' ? 'submitted' : status,
      media: [{ kind: 'video', local_path: join(cache, 'result.mp4') }],
      ...reply,
    }
    return Response.json({ id, result: { content: [{ type: 'text', text: JSON.stringify(data) }] } })
  }))
  restart()
})
afterEach(() => {
  service.dispose()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  db.close()
  rmSync(root, { recursive: true, force: true })
})

it('只导入明确引用的主图，坏包、越界路径、缺图或伪图片被拒绝', () => {
  expect(parseEpisode(zip('一')).images.map(i => i.name)).toEqual([ref])
  expect(() => parseEpisode(Buffer.from('invalid'))).toThrow()
  expect(() => parseEpisode(zip('一', '../bad.png'))).toThrow()
  expect(() => parseEpisode(zip('一', 'assets/other.png'))).toThrow(/缺少/)
  expect(() => parseEpisode(zip('一', ref, Buffer.from('bad')))).toThrow()
  expect(() => parseEpisode(zip('a'.repeat(8001)))).toThrow()
  expect(() => parseEpisode(zip('sk-' + 'x'.repeat(20)))).toThrow(/密钥/)
})

it('私有路由支持二进制 ZIP，配置不回显，过滤未登录、不支持视频、低余额与未知账号', async () => {
  accounts.push({ ...account('F', 55), auth_state: 'unknown' }, { ...account('G', 60), capabilities: ['image_gen'] })
  const config = { type: 'http', url: 'http://127.0.0.1:19732/mcp', headers: { Authorization: 'Bearer updated-test-only' } }
  const exported = () => JSON.stringify({ mcpServers: { 'diehao-desktop': config } })
  const response = await request({ action: 'connect', key: exported() })
  config.url = 'https://example.invalid/mcp'
  expect((await request({ action: 'connect', key: exported() })).status).toBe(400)
  const result = await response.json()
  expect(result.accounts).toHaveLength(5)
  expect(eligibleAccounts(result.accounts, 20).map(a => a.id)).toEqual(['A', 'C', 'B'])
  expect(settings.getDiehaoKey()).toBe('updated-test-only')
  const imported = await route.get(api)!(new Request(`http://localhost${api}?name=01.zip`, { method: 'POST', headers: { 'Content-Type': 'application/zip' }, body: new Uint8Array(zip('一')) }))
  expect((await imported.json()).phase).toBe('ready')
  expect(await (await request()).text()).not.toContain('updated-test-only')
  expect((await request({ action: 'start' })).status).toBe(400)
  expect((await request({ action: 'connect', key: 'dh-gw-invalid' })).status).toBe(400)
})

it('一对一原子校验，重复账号、额度未知和未确认均不会入队', async () => {
  await expect(service.start(plan(['A', 'A']))).rejects.toThrow()
  await expect(service.start(plan(['D']))).rejects.toThrow()
  await expect(service.start({ ...plan(), confirmed: false })).rejects.toThrow()
  expect(service.view().jobs.every(j => j.phase === 'ready')).toBe(true)
  expect(starts).toEqual([])
})

it('小余额达标者优先、限制并发，暂停不阻止已提交项入库，重启后不自动消费', async () => {
  await service.start(plan())
  await vi.advanceTimersByTimeAsync(1)
  expect(starts).toEqual(['A', 'C'])
  expect(service.view().jobs.map(j => j.phase)).toEqual(['queued', 'polling', 'polling'])
  service.control('pause')
  restart()
  expect(service.view().paused).toBe(true)
  status = 'waiting_approval'
  await vi.advanceTimersByTimeAsync(1)
  expect(service.view().jobs[1].phase).toBe('approval')
  writeFileSync(join(cache, 'result.mp4'), mp4)
  status = 'done'
  await vi.advanceTimersByTimeAsync(4000)
  const saved = service.view().jobs[1]
  expect(saved.phase).toBe('saved')
  expect(saved.log.map(l => l.phase)).toEqual(['ready', 'queued', 'submitting', 'polling', 'approval', 'saved'])
  expect(assets.getById(saved.assetId!)?.name).toBe('1.mp4')
  expect(service.import('copy.zip', zip('1')).assetId).toBe(saved.assetId)
  expect(starts).toHaveLength(2)
  service.control('resume')
  await vi.advanceTimersByTimeAsync(1)
  expect(starts).toEqual(['A', 'C', 'B'])
})

it('出队前复查余额，不足时不换号；撤出队列不消费', async () => {
  await service.start(plan(['A']))
  accounts[0].quota_percent = 0
  await vi.advanceTimersByTimeAsync(1)
  expect(service.view().jobs[0].phase).toBe('ready')
  await service.start(plan(['B']))
  service.control('clearQueue')
  await vi.advanceTimersByTimeAsync(1)
  expect(starts).toEqual([])
})

it('在线账号生成时需要重新登录：保留原任务、跳过账号并继续其余队列', async () => {
  await service.start({ ...plan(['A', 'B']), concurrency: 1 })
  status = 'needs_auth'
  await vi.advanceTimersByTimeAsync(4001)
  const job = service.view().jobs[0]
  expect(job).toMatchObject({ phase: 'skipped', taskId: 't-A', account: { id: 'A' } })
  expect(service.view().paused).toBe(false)
  status = 'done'
  writeFileSync(join(cache, 'result.mp4'), mp4)
  await vi.advanceTimersByTimeAsync(8000)
  expect(service.view().jobs[1].phase).toBe('saved')
  restart()
  const other = service.import('other.zip', zip('other'))
  await expect(service.start({ scope: [other.id], assignments: [{ id: other.id, accountId: 'A' }], floor: 20, concurrency: 1, confirmed: true })).rejects.toThrow(/不可用/)
  expect(service.import('copy.zip', zip('0')).phase).toBe('skipped')
  status = 'needs_auth'
  service.control('recheck', job.id)
  await vi.advanceTimersByTimeAsync(1)
  expect(service.view().jobs[0].phase).toBe('skipped')
  expect(starts).toEqual(['A', 'B'])
})

it('分配后掉线的账号不阻塞同批其他账号，未提交集可手动重新分配', async () => {
  const input = plan(['A', 'B', 'C'])
  accounts[0].auth_state = 'needs_auth'
  await service.start(input)
  accounts[2].auth_state = 'needs_auth'
  await vi.advanceTimersByTimeAsync(1)
  expect(starts).toEqual(['B'])
  expect(service.view().jobs.map(j => j.phase)).toEqual(['ready', 'polling', 'ready'])
  expect(service.view().paused).toBe(false)
})

it('重启识别旧版需授权记录，不改变其他待核对任务或自动提交', async () => {
  plan(['A', 'B'])
  const saved = settings.getDiehaoBatch()
  Object.assign(saved.jobs[0], { phase: 'review', account: { id: 'A' }, taskId: 't-A', note: '请在叠号重新授权该账号。' })
  Object.assign(saved.jobs[1], { phase: 'review', note: '提交结果未知' })
  settings.setDiehaoBatch(saved)
  restart()
  await vi.advanceTimersByTimeAsync(8000)
  expect(service.view().jobs[0]).toMatchObject({ phase: 'skipped', taskId: 't-A' })
  expect(service.view().jobs[1].phase).toBe('review')
  expect(starts).toEqual([])
})

it('提交超时暂停，新进程不盲目重发，需显式核对才可重置', async () => {
  disconnect = 'diehao_start_task'
  await service.start(plan(['A']))
  await vi.advanceTimersByTimeAsync(1)
  restart()
  await vi.advanceTimersByTimeAsync(60000)
  expect(starts).toEqual(['A'])
  const job = service.view().jobs[0]
  expect(job.phase).toBe('review')
  expect((await request({ action: 'release', id: job.id })).status).toBe(400)
  expect((await request({ action: 'release', id: job.id, confirmed: true })).status).toBe(200)
  expect(job.phase).toBe('ready')
})

it('轮询掉线与本地缓存缺失只允许查原任务，不能视作成功', async () => {
  disconnect = 'diehao_get_task'
  await service.start(plan(['A']))
  await vi.advanceTimersByTimeAsync(12001)
  const job = service.view().jobs[0]
  expect(job.phase).toBe('review')
  disconnect = ''
  status = 'done'
  service.control('recheck', job.id)
  await vi.advanceTimersByTimeAsync(1)
  expect(job.phase).toBe('waiting_media')
  expect(job.assetId).toBeUndefined()
  writeFileSync(join(cache, 'result.mp4'), mp4)
  await vi.advanceTimersByTimeAsync(4000)
  expect(job.phase).toBe('saved')
  expect(starts).toEqual(['A'])
})

it('重启时没有远端 ID 的提交变成待核对，不丢失原账号或重提', async () => {
  await service.start(plan(['A', 'B']))
  const saved = settings.getDiehaoBatch()
  saved.jobs[0].phase = 'submitting'
  settings.setDiehaoBatch(saved)
  restart()
  await vi.advanceTimersByTimeAsync(8000)
  expect(service.view().jobs[0]).toMatchObject({ phase: 'review', account: { id: 'A' } })
  expect(service.view().paused).toBe(true)
  expect(starts).toEqual([])
})

const link = 'https://muse.ai/files/test-only/fictional-episode.mp4'

it('同时索要免登录直链和附件，入库后保留正文中的直链但不写入日志', async () => {
  reply = { content: `成片下载：\n\`\`\`\n${link}\n\`\`\`` }
  writeFileSync(join(cache, 'result.mp4'), mp4)
  status = 'done'
  await service.start(plan(['A']))
  await vi.advanceTimersByTimeAsync(4001)
  const prompt = vi.mocked(fetch).mock.calls.map(([, init]) => JSON.parse(String(init?.body)).params.arguments.prompt).find(Boolean)
  expect(prompt).toMatch(/MP4 附件.*下载直链.*无需登录/)
  restart()
  const job = service.view().jobs[0]
  expect(job).toMatchObject({ phase: 'saved', downloadUrl: link })
  expect(job.assetId).toBeTruthy()
  expect(JSON.stringify(job.log)).not.toContain(link)
  expect(starts).toEqual(['A'])
})

it('仅返回媒体 URL 时可下载但不冒充入库，自动等到视频后仍保留链接', async () => {
  reply = { media: [{ kind: 'video', url: link }] }
  status = 'done'
  await service.start(plan(['A']))
  await vi.advanceTimersByTimeAsync(4001)
  const job = service.view().jobs[0]
  expect(job).toMatchObject({ phase: 'waiting_media', downloadUrl: link })
  expect(job.assetId).toBeUndefined()
  expect(service.view().paused).toBe(false)
  expect(() => service.control('release', job.id)).toThrow()
  reply = {}
  writeFileSync(join(cache, 'result.mp4'), mp4)
  await vi.advanceTimersByTimeAsync(4000)
  expect(job).toMatchObject({ phase: 'saved', downloadUrl: link })
  expect(job.mediaWaitUntil).toBeUndefined()
  expect(starts).toEqual(['A'])
})

it('拒绝不可信外链，晚到的链接与本地视频只补录到原任务且不重复入库', async () => {
  reply = { content: 'https://muse.ai.example.invalid/files/test.mp4 https://muse.ai/files/../outside.mp4', media: [{ kind: 'video', url: 'file:///movie.mp4' }] }
  status = 'done'
  await service.start(plan(['A']))
  await vi.advanceTimersByTimeAsync(4001)
  const job = service.view().jobs[0]
  expect(job.phase).toBe('waiting_media')
  expect(job.downloadUrl).toBeUndefined()
  expect(() => service.attachResult(job.id, 'wrong', link, mp4)).toThrow()
  expect(() => service.attachResult(job.id, job.taskId!, 'javascript:alert(1)', mp4)).toThrow()
  expect(() => service.attachResult(job.id, job.taskId!, link, png)).toThrow()
  expect(job.downloadUrl).toBeUndefined()
  const form = new FormData()
  form.set('id', job.id)
  form.set('taskId', job.taskId!)
  form.set('url', link)
  form.set('video', new Blob([new Uint8Array(mp4)], { type: 'video/mp4' }), 'test.mp4')
  const response = await route.get(api)!(new Request(`http://localhost${api}`, { method: 'POST', body: form }))
  expect(response.status).toBe(200)
  expect(job).toMatchObject({ phase: 'saved', downloadUrl: link })
  expect(assets.getById(job.assetId!)?.name).toBe('0.mp4')
  expect(() => service.attachResult(job.id, job.taskId!, link, mp4)).toThrow()
  expect(starts).toEqual(['A'])
})

it('需登录账号独立保存，重置、重复导入、刷新与重启都不会解除停用', async () => {
  await service.start(plan(['A']))
  status = 'needs_auth'
  await vi.advanceTimersByTimeAsync(4001)
  const job = service.view().jobs[0]
  expect(settings.getDiehaoBlockedAccounts()?.map(a => a.id)).toEqual(['A'])
  service.control('release', job.id)
  expect(service.import('copy.zip', zip('0')).account).toBeUndefined()
  restart()
  await service.connect()
  expect(service.view().blockedAccounts.map(a => a.id)).toEqual(['A'])
  await expect(service.start(plan(['A']))).rejects.toThrow(/不可用/)
  accounts[0].auth_state = 'needs_auth'
  await expect(service.start(plan(['A']))).rejects.toThrow(/不可用/)
  expect(starts).toEqual(['A'])
  await service.start(plan(['B']))
  await vi.advanceTimersByTimeAsync(1)
  expect(starts).toEqual(['A', 'B'])
})

it('恢复账号必须明确确认且在线有视频权限，只解除停用，不重发历史任务', async () => {
  await service.start(plan(['A']))
  status = 'needs_auth'
  await vi.advanceTimersByTimeAsync(4001)
  expect((await request({ action: 'restoreAccount', id: 'A' })).status).toBe(400)
  expect((await request({ action: 'restoreAccount', id: 1, confirmed: true })).status).toBe(400)
  expect((await request({ action: 'restoreAccount', id: 'unknown', confirmed: true })).status).toBe(400)
  const restore = () => request({ action: 'restoreAccount', id: 'A', confirmed: true })
  accounts[0].auth_state = 'needs_auth'
  expect((await restore()).status).toBe(400)
  accounts[0].auth_state = 'logged_in'
  accounts[0].capabilities = ['image_gen']
  expect((await restore()).status).toBe(400)
  accounts[0].capabilities = ['video_gen']
  expect((await restore()).status).toBe(200)
  restart()
  await vi.advanceTimersByTimeAsync(8000)
  expect(service.view().blockedAccounts).toEqual([])
  expect(service.view().jobs[0]).toMatchObject({ phase: 'skipped', taskId: 't-A' })
  expect(starts).toEqual(['A'])
  const other = service.import('new.zip', zip('new'))
  await service.start({ scope: service.view().jobs.map(j => j.id), assignments: [{ id: other.id, accountId: 'A' }], floor: 20, concurrency: 1, confirmed: true })
  await vi.advanceTimersByTimeAsync(1)
  expect(starts).toEqual(['A', 'A'])
})

it('首次升级迁移旧跳过记录，手动恢复后不再由历史记录重新停用', async () => {
  plan(['A'])
  const batch = settings.getDiehaoBatch()
  Object.assign(batch.jobs[0], { phase: 'skipped', account: { id: 'A', name: 'A', remaining: 20 }, taskId: 't-A' })
  settings.setDiehaoBatch(batch)
  db.db.prepare('DELETE FROM app_settings WHERE key = ?').run('diehao.blockedAccounts')
  restart()
  expect(service.view().blockedAccounts.map(a => a.id)).toEqual(['A'])
  await service.restoreAccount('A')
  restart()
  expect(service.view().blockedAccounts).toEqual([])
  expect(service.view().jobs[0].phase).toBe('skipped')
  expect(starts).toEqual([])
})

it('出队前仍校验独立停用记录，不能通过已有队列绕过', async () => {
  await service.start(plan(['A', 'B']))
  settings.setDiehaoBlockedAccounts([{ id: 'A', name: 'A', remaining: 20 }])
  restart()
  await expect(service.restoreAccount('A')).rejects.toThrow(/批次/)
  service.control('resume')
  await vi.advanceTimersByTimeAsync(1)
  expect(service.view().jobs[0].phase).toBe('ready')
  expect(starts).toEqual(['B'])
})

it('文字结束后等待成片并占用并发槽，重启不延长截止时间，晚到附件自动入库', async () => {
  await service.start({ ...plan(['A', 'B']), concurrency: 1 })
  status = 'done'
  reply = { content: '正在生成，请稍候。', media: [] }
  await vi.advanceTimersByTimeAsync(4001)
  let job = service.view().jobs[0]
  const deadline = job.mediaWaitUntil!
  expect(job.phase).toBe('waiting_media')
  expect(deadline - Date.now()).toBeGreaterThan(599000)
  expect(service.view().paused).toBe(false)
  expect(() => service.control('release', job.id)).toThrow()
  expect(() => service.control('recheck', job.id)).toThrow()
  await vi.advanceTimersByTimeAsync(4000)
  status = 'streaming'
  await vi.advanceTimersByTimeAsync(4000)
  status = 'waiting_approval'
  await vi.advanceTimersByTimeAsync(4000)
  expect(job).toMatchObject({ phase: 'waiting_media', mediaWaitUntil: deadline })
  restart()
  status = 'done'
  await vi.advanceTimersByTimeAsync(1)
  job = service.view().jobs[0]
  expect(job).toMatchObject({ phase: 'waiting_media', mediaWaitUntil: deadline })
  expect(starts).toEqual(['A'])
  writeFileSync(join(cache, 'result.mp4'), mp4)
  reply = { content: link }
  await vi.advanceTimersByTimeAsync(4000)
  expect(job).toMatchObject({ phase: 'saved', downloadUrl: link })
  expect(job.mediaWaitUntil).toBeUndefined()
  expect(starts).toEqual(['A'])
  service.control('resume')
  await vi.advanceTimersByTimeAsync(1)
  expect(starts).toEqual(['A', 'B'])
})

it('等待超时暂停新提交并停止自动查询，手动复查只重开原任务的等待窗口', async () => {
  await service.start({ ...plan(['A', 'B']), concurrency: 1 })
  status = 'done'
  reply = { media: [] }
  await vi.advanceTimersByTimeAsync(4001)
  const deadline = service.view().jobs[0].mediaWaitUntil!
  vi.setSystemTime(deadline - 1000)
  restart()
  await vi.advanceTimersByTimeAsync(4001)
  const job = service.view().jobs[0]
  expect(job.phase).toBe('review')
  expect(job.note).toMatch(/10 分钟/)
  expect(job.mediaWaitUntil).toBeUndefined()
  expect(service.view().paused).toBe(true)
  const count = vi.mocked(fetch).mock.calls.length
  await vi.advanceTimersByTimeAsync(60000)
  expect(vi.mocked(fetch)).toHaveBeenCalledTimes(count)
  expect(starts).toEqual(['A'])
  service.control('recheck', job.id)
  await vi.advanceTimersByTimeAsync(1)
  expect(job.phase).toBe('waiting_media')
  expect(job.mediaWaitUntil).toBeGreaterThan(deadline)
  expect(starts).toEqual(['A'])
})

it('仅有直链时等满时限后保留下载与补录，不冒充入库也不自动重发', async () => {
  await service.start(plan(['A']))
  status = 'done'
  reply = { media: [] }
  await vi.advanceTimersByTimeAsync(4001)
  let job = service.view().jobs[0]
  const deadline = job.mediaWaitUntil!
  service.attachResult(job.id, job.taskId!, link)
  expect(job).toMatchObject({ phase: 'waiting_media', mediaWaitUntil: deadline, downloadUrl: link })
  vi.setSystemTime(deadline + 1)
  restart()
  await vi.advanceTimersByTimeAsync(1)
  job = service.view().jobs[0]
  expect(job).toMatchObject({ phase: 'linked', downloadUrl: link })
  expect(job.assetId).toBeUndefined()
  expect(service.view().paused).toBe(false)
  expect(() => service.control('release', job.id)).toThrow()
  writeFileSync(join(cache, 'result.mp4'), mp4)
  reply = {}
  service.control('recheck', job.id)
  await vi.advanceTimersByTimeAsync(1)
  expect(job).toMatchObject({ phase: 'saved', downloadUrl: link })
  expect(starts).toEqual(['A'])
})

it.each(['done', 'needs_auth', 'error'])('等待中手动入库后，迟到的 %s 响应不覆盖成片或重复入库', async outcome => {
  await service.start(plan(['A']))
  status = 'done'
  reply = { media: [] }
  await vi.advanceTimersByTimeAsync(4001)
  const job = service.view().jobs[0]
  let settle!: () => void
  vi.mocked(fetch).mockImplementationOnce((_, init) => new Promise((resolve, reject) => {
    const { id } = JSON.parse(String(init?.body))
    settle = () => outcome === 'error' ? reject(new Error('late test failure')) : resolve(Response.json({ id, result: { content: [{ type: 'text', text: JSON.stringify({ account: { provider_id: 'muse', account_uuid: 'A' }, task_id: 't-A', status: outcome, media: [{ kind: 'video', local_path: join(cache, 'result.mp4') }] }) }] } }))
  }))
  vi.advanceTimersByTime(4000)
  expect(settle).toBeTypeOf('function')
  const save = vi.spyOn(assets, 'save')
  service.attachResult(job.id, job.taskId!, link, mp4)
  const assetId = job.assetId
  settle()
  await vi.advanceTimersByTimeAsync(1)
  expect(job).toMatchObject({ phase: 'saved', assetId, downloadUrl: link })
  expect(job.mediaWaitUntil).toBeUndefined()
  expect(save).toHaveBeenCalledTimes(1)
  expect(service.view().blockedAccounts).toEqual([])
  expect(service.view().paused).toBe(false)
  expect(starts).toEqual(['A'])
})

it('账号默认启用；停用、删除和恢复独立持久化，刷新不覆盖且不发生成请求', async () => {
  await service.connect()
  expect(service.view().accountSettings).toEqual({ disabled: [], removed: [] })
  expect((await request({ action: 'disableAccount', id: 'A' })).status).toBe(200)
  expect((await request({ action: 'removeAccount', id: 'B', confirmed: true })).status).toBe(200)
  restart()
  await service.connect()
  expect(service.view().accountSettings).toEqual({ disabled: ['A'], removed: ['B'] })
  await expect(service.start(plan(['A']))).rejects.toThrow(/不可用/)
  await expect(service.start(plan(['B']))).rejects.toThrow(/不可用/)
  expect((await request({ action: 'enableAccount', id: 'B' })).status).toBe(400)
  expect((await request({ action: 'removeAccount', id: 'A', confirmed: true })).status).toBe(200)
  expect((await request({ action: 'undoRemoveAccount', id: 'A' })).status).toBe(200)
  expect(service.view().accountSettings.disabled).toEqual(['A'])
  expect((await request({ action: 'enableAccount', id: 'A' })).status).toBe(200)
  expect((await request({ action: 'undoRemoveAccount', id: 'B' })).status).toBe(200)
  expect(starts).toEqual([])
  restart()
  expect(service.view().accountSettings).toEqual({ disabled: [], removed: [] })
  await service.start(plan(['A', 'B']))
  await vi.advanceTimersByTimeAsync(1)
  expect(starts).toEqual(['A', 'B'])
})

it('账号操作拒绝非法 ID、未经确认的删除及活动批次的修改', async () => {
  await service.connect()
  expect((await request({ action: 'disableAccount', id: 'unknown' })).status).toBe(400)
  expect((await request({ action: 'enableAccount', id: 12 })).status).toBe(400)
  expect((await request({ action: 'removeAccount', id: 'A' })).status).toBe(400)
  expect((await request({ action: 'undoRemoveAccount', id: 'A' })).status).toBe(400)
  await service.start(plan(['A']))
  service.control('pause')
  expect((await request({ action: 'disableAccount', id: 'A' })).status).toBe(400)
  service.control('resume')
  await vi.advanceTimersByTimeAsync(1)
  expect((await request({ action: 'removeAccount', id: 'A', confirmed: true })).status).toBe(400)
  expect(service.view().accountSettings).toEqual({ disabled: [], removed: [] })
})

it('停用与删除在恢复队列出队时复查，不换号或阻止其他可用账号', async () => {
  await service.start(plan(['A', 'B', 'C']))
  settings.setDiehaoAccountSettings({ disabled: ['A'], removed: ['B'] })
  restart()
  service.control('resume')
  await vi.advanceTimersByTimeAsync(4001)
  expect(starts).toEqual(['C'])
  expect(service.view().jobs.map(j => j.phase)).toEqual(['ready', 'ready', 'polling'])
})

it('删除不修改历史任务，恢复列表和启用开关不能绕过重新登录', async () => {
  await service.start(plan(['A']))
  status = 'needs_auth'
  await vi.advanceTimersByTimeAsync(4001)
  const before = settings.getDiehaoBatch()
  service.manageAccount('removeAccount', 'A')
  restart()
  await service.connect()
  service.manageAccount('undoRemoveAccount', 'A')
  expect(() => service.manageAccount('enableAccount', 'A')).toThrow(/重新登录/)
  expect(service.view().blockedAccounts.map(a => a.id)).toEqual(['A'])
  expect(settings.getDiehaoBatch()).toEqual(before)
  expect(starts).toEqual(['A'])
})

function automaticPlan(count: number, concurrency = 2) {
  const scope = Array.from({ length: count }, (_, i) => service.import(`T${count - i}.zip`, zip(`episode-${count - i}`)).id)
  return { automatic: true, scope, assignments: [], confirmed: true, floor: 20, concurrency }
}

it('总包按目录自然拆分十集，主图隔离、内容去重，坏集不影响其他集', async () => {
  const entries = Array.from({ length: 11 }, (_, i) => {
    const dir = `整季/第${11 - i}集/`
    return [
      { name: `${dir}prompts/all-in-one-prompts.md`, data: Buffer.from(`${i} ${ref} ${ref}`) },
      { name: `${dir}${i === 0 ? 'other.png' : ref}`, data: png },
      ...Array.from({ length: 5 }, (_, n) => ({ name: `${dir}${n}.md`, data: Buffer.from('test') })),
    ]
  }).flat()
  const parts = await episodeArchives(new File([Uint8Array.from(buildStoredZip(entries))], '整季.zip'))
  expect(parts.map(f => f.name)).toEqual(Array.from({ length: 11 }, (_, i) => `第${i + 1}集.zip`))
  for (const part of parts.slice(0, 10)) service.import(part.name, Buffer.from(await part.arrayBuffer()))
  const bad = Buffer.from(await parts[10].arrayBuffer())
  expect(() => service.import('bad.zip', bad)).toThrow(/缺少/)
  expect(service.import('duplicate.zip', zip('10')).name).toBe('第1集.zip')
  expect(service.view().jobs).toHaveLength(10)
  expect(starts).toEqual([])
})

it('总包拒绝路径穿越、重复目录项、嵌套冲突、损坏的目录；单集包保持原样', async () => {
  const file = new File([Uint8Array.from(zip('test'))], 'single.zip')
  expect((await episodeArchives(file))[0]).toBe(file)
  const pack = (...names: string[]) => new File([Uint8Array.from(buildStoredZip(names.map(name => ({ name, data: png }))))], 'batch.zip')
  const marker = 'prompts/all-in-one-prompts.md'
  const [missing] = await episodeArchives(pack(`bad/${ref}`, `good/${marker}`))
  expect(missing.name).toBe('bad.zip')
  const data = Buffer.from(await missing.arrayBuffer())
  expect(() => parseEpisode(data)).toThrow(/prompts/)
  await expect(episodeArchives(pack(`a/${marker}`, '../bad'))).rejects.toThrow(/路径/)
  await expect(episodeArchives(pack('a/x', 'A/X'))).rejects.toThrow(/重复/)
  await expect(episodeArchives(pack(`a/${marker}`, `a/b/${marker}`))).rejects.toThrow(/独立/)
  await expect(episodeArchives(new File(['bad'], 'bad.zip'))).rejects.toThrow(/不完整/)
})

it('全自动仅处理所选十集，两账号轮转、自然排序、低余额优先，不提交历史待分配项', async () => {
  const old = service.import('old.zip', zip('old'))
  accounts = [account('B', 70), account('A', 25)]
  const input = automaticPlan(10, 4)
  expect((await request({ action: 'start', ...input })).status).toBe(200)
  await vi.advanceTimersByTimeAsync(1)
  expect(starts).toEqual(['A', 'B'])
  expect(service.view().jobs.find(j => j.name === 'T1.zip')?.account?.id).toBe('A')
  expect(service.view().jobs.find(j => j.name === 'T2.zip')?.account?.id).toBe('B')
  await vi.advanceTimersByTimeAsync(4000)
  expect(starts).toHaveLength(2)
  expect(service.view().paused).toBe(false)
  writeFileSync(join(cache, 'result.mp4'), mp4)
  status = 'done'
  await vi.advanceTimersByTimeAsync(24000)
  expect(starts).toEqual(Array(5).fill(['A', 'B']).flat())
  expect(old.phase).toBe('ready')
  expect(service.view().jobs.filter(j => j.phase === 'saved')).toHaveLength(10)
  expect(service.view().jobs.every(j => j.log.filter(l => l.phase === 'submitting').length <= 1)).toBe(true)
  await expect(service.start(input)).rejects.toThrow(/已处理/)
})

it('全自动用最新余额补位，无账号时暂停，重启不消费，恢复前再查余额', async () => {
  await service.start(automaticPlan(3, 1))
  await vi.advanceTimersByTimeAsync(1)
  accounts[0].quota_percent = 5
  accounts[1].quota_percent = 21
  status = 'done'
  writeFileSync(join(cache, 'result.mp4'), mp4)
  await vi.advanceTimersByTimeAsync(4000)
  expect(starts).toEqual(['A', 'B'])
  accounts = [account('C', 19)]
  await vi.advanceTimersByTimeAsync(4000)
  expect(service.view().paused).toBe(true)
  expect(service.view().jobs[0]).toMatchObject({ phase: 'queued', note: expect.stringContaining('已暂停') })
  expect(service.view().onlineAccounts?.[0].remaining).toBe(19)
  restart()
  accounts[0].quota_percent = 22
  await vi.advanceTimersByTimeAsync(12000)
  expect(starts).toHaveLength(2)
  service.control('resume')
  await vi.advanceTimersByTimeAsync(4001)
  expect(starts).toEqual(['A', 'B', 'C'])
  expect(service.view().jobs.every(j => j.phase === 'saved')).toBe(true)
})

it('全自动排除删除、停用和需登录账号；失效的原任务保留，不换号重发', async () => {
  await service.connect()
  service.manageAccount('disableAccount', 'B')
  service.manageAccount('removeAccount', 'C')
  await service.start(automaticPlan(3))
  status = 'needs_auth'
  await vi.advanceTimersByTimeAsync(4001)
  expect(starts).toEqual(['A'])
  expect(service.view().jobs[2]).toMatchObject({ phase: 'skipped', taskId: 't-A' })
  expect(service.view().paused).toBe(true)
  accounts.push(account('F', 50))
  service.control('resume')
  await vi.advanceTimersByTimeAsync(1)
  expect(starts).toEqual(['A', 'F'])
  expect(service.view().jobs[1].account?.id).toBe('F')
})

it('全自动等待成片期间独占账号，提交未知时暂停，不盲目补位', async () => {
  accounts = [account('A', 50)]
  await service.start(automaticPlan(3))
  status = 'done'
  reply = { media: [] }
  await vi.advanceTimersByTimeAsync(12001)
  expect(starts).toEqual(['A'])
  const job = service.view().jobs[2]
  expect(job.phase).toBe('waiting_media')
  service.attachResult(job.id, job.taskId!, '', mp4)
  disconnect = 'diehao_start_task'
  await vi.advanceTimersByTimeAsync(12000)
  expect(service.view().jobs.map(j => j.phase)).toEqual(['queued', 'review', 'saved'])
  expect(service.view().paused).toBe(true)
  service.control('resume')
  await vi.advanceTimersByTimeAsync(4000)
  expect(starts).toEqual(['A', 'A'])
})

it('全自动在复查额度期间撤出队列，迟到的账号响应不会导致提交', async () => {
  await service.start(automaticPlan(2))
  await expect(service.connect('test-only')).rejects.toThrow(/配置/)
  let release!: () => void
  vi.mocked(fetch).mockImplementationOnce((_url, init) => new Promise(resolve => {
    const { id } = JSON.parse(String(init?.body))
    release = () => resolve(Response.json({ id, result: { content: [{ type: 'text', text: JSON.stringify({ accounts }) }] } }))
  }))
  await vi.advanceTimersByTimeAsync(1)
  service.control('clearQueue')
  release()
  await vi.advanceTimersByTimeAsync(8000)
  expect(service.view().jobs.every(j => j.phase === 'ready')).toBe(true)
  expect(starts).toEqual([])
})

it('全自动拒绝空范围、重复项、混合手选和无可用账号，撤出队列不提交', async () => {
  const input = automaticPlan(2)
  await expect(service.start({ ...input, scope: [] })).rejects.toThrow()
  await expect(service.start({ ...input, scope: [input.scope[0], input.scope[0]] })).rejects.toThrow()
  await expect(service.start({ ...input, assignments: [{ accountId: 'A', id: input.scope[0] }] })).rejects.toThrow()
  await expect(service.start({ ...input, floor: 99 })).rejects.toThrow(/可用账号/)
  await service.start(input)
  service.control('clearQueue')
  await vi.advanceTimersByTimeAsync(4001)
  expect(service.view().jobs.every(j => j.phase === 'ready')).toBe(true)
  expect(starts).toEqual([])
})

it('等待成片通过官方 sync_remote 补拉，远端同步至少间隔 30 秒且只查原任务', async () => {
  reply = { media: [] }
  status = 'done'
  await service.start(plan(['A']))
  await vi.advanceTimersByTimeAsync(4001)
  const calls = () => vi.mocked(fetch).mock.calls.map(([, init]) => JSON.parse(String(init?.body)).params).filter(p => p.name === 'diehao_get_task')
  expect(calls()[0].arguments).toEqual({ task_id: 't-A', sync_remote: false })
  await vi.advanceTimersByTimeAsync(4000)
  expect(calls().filter(p => p.arguments.sync_remote)).toHaveLength(1)
  await vi.advanceTimersByTimeAsync(28000)
  expect(calls().filter(p => p.arguments.sync_remote)).toHaveLength(1)
  await vi.advanceTimersByTimeAsync(4000)
  expect(calls().filter(p => p.arguments.sync_remote)).toHaveLength(2)
  expect(calls().every(p => p.arguments.task_id === 't-A')).toBe(true)
  expect(starts).toEqual(['A'])
})

it('同一任务的首个附件不可用时尝试其余附件，匹配所选附件的直链', async () => {
  const other = 'https://muse.ai/files/test-only/second.mp4'
  writeFileSync(join(root, 'outside.mp4'), mp4)
  writeFileSync(join(cache, 'result.mp4'), mp4)
  reply = { media: [
    { kind: 'video', local_path: join(root, 'outside.mp4'), url: link },
    { kind: 'video', local_path: join(cache, 'missing.mp4'), url: link },
    { kind: 'video', local_path: join(cache, 'result.mp4'), url: other },
  ] }
  status = 'done'
  const save = vi.spyOn(assets, 'save')
  await service.start(plan(['A']))
  await vi.advanceTimersByTimeAsync(4001)
  expect(service.view().jobs[0]).toMatchObject({ phase: 'saved', downloadUrl: other })
  expect(save).toHaveBeenCalledTimes(1)
  expect(starts).toEqual(['A'])
})

it('MP4 原子不完整、长度不符或未落盘会继续等待，不延长时限', async () => {
  const path = join(cache, 'result.mp4')
  const broken = Buffer.concat([mp4, Buffer.from('000000406d646174', 'hex')])
  writeFileSync(path, broken)
  expect(() => readCachedMp4(cache, path)).toThrow(/不完整/)
  status = 'done'
  await service.start(plan(['A']))
  await vi.advanceTimersByTimeAsync(4001)
  const job = service.view().jobs[0]
  const deadline = job.mediaWaitUntil
  expect(job.phase).toBe('waiting_media')
  expect(job.assetId).toBeUndefined()
  writeFileSync(path, mp4)
  expect(() => readCachedMp4(cache, path, mp4.length + 1)).toThrow(/落盘/)
  reply = { content: link }
  await vi.advanceTimersByTimeAsync(4000)
  expect(job).toMatchObject({ phase: 'saved', downloadUrl: link })
  expect(job.mediaWaitUntil).toBeUndefined()
  expect(deadline).toBeGreaterThan(Date.now())
  expect(starts).toEqual(['A'])
})

it('MP4 已入库后继续补拉直链，重启保留时限，成功后停止且不重复保存', async () => {
  writeFileSync(join(cache, 'result.mp4'), mp4)
  status = 'done'
  await service.start(plan(['A']))
  await vi.advanceTimersByTimeAsync(4001)
  const first = service.view().jobs[0]
  const deadline = first.mediaWaitUntil
  const assetId = first.assetId
  expect(first.phase).toBe('saved')
  expect(deadline).toBeGreaterThan(Date.now())
  restart()
  const save = vi.spyOn(assets, 'save')
  expect(service.view().jobs[0].mediaWaitUntil).toBe(deadline)
  reply = { content: link }
  await vi.advanceTimersByTimeAsync(1)
  expect(service.view().jobs[0]).toMatchObject({ phase: 'saved', assetId, downloadUrl: link })
  expect(service.view().jobs[0].mediaWaitUntil).toBeUndefined()
  const count = vi.mocked(fetch).mock.calls.length
  await vi.advanceTimersByTimeAsync(60000)
  expect(vi.mocked(fetch)).toHaveBeenCalledTimes(count)
  expect(save).not.toHaveBeenCalled()
  expect(starts).toEqual(['A'])
})

it('已入库缺链接超时不降级，手动同步只查旧任务，不能重置成片', async () => {
  writeFileSync(join(cache, 'result.mp4'), mp4)
  status = 'done'
  await service.start(plan(['A']))
  await vi.advanceTimersByTimeAsync(4001)
  const first = service.view().jobs[0]
  vi.setSystemTime(first.mediaWaitUntil! + 1)
  restart()
  await vi.advanceTimersByTimeAsync(1)
  const job = service.view().jobs[0]
  expect(job).toMatchObject({ phase: 'saved', assetId: first.assetId })
  expect(job.note).toMatch(/补拉直链已达 10 分钟/)
  expect(service.view().paused).toBe(false)
  expect(() => service.control('release', job.id)).toThrow()
  service.control('recheck', job.id)
  reply = { content: link }
  await vi.advanceTimersByTimeAsync(1)
  expect(job).toMatchObject({ phase: 'saved', assetId: first.assetId, downloadUrl: link })
  expect(starts).toEqual(['A'])
})

it('已保存成片的晚到同步响应不能覆盖人工补录的直链', async () => {
  writeFileSync(join(cache, 'result.mp4'), mp4)
  status = 'done'
  await service.start(plan(['A']))
  await vi.advanceTimersByTimeAsync(4001)
  const job = service.view().jobs[0]
  let settle!: () => void
  vi.mocked(fetch).mockImplementationOnce((_, init) => new Promise(resolve => {
    const { id } = JSON.parse(String(init?.body))
    settle = () => resolve(Response.json({ id, result: { content: [{ text: JSON.stringify({ task_id: 't-A', account: { provider_id: 'muse', account_uuid: 'A' }, status: 'needs_auth' }) }] } }))
  }))
  vi.advanceTimersByTime(4000)
  expect(settle).toBeTypeOf('function')
  service.attachResult(job.id, job.taskId!, link)
  settle()
  await vi.advanceTimersByTimeAsync(1)
  expect(job).toMatchObject({ phase: 'saved', downloadUrl: link })
  expect(service.view().blockedAccounts).toEqual([])
  expect(starts).toEqual(['A'])
})

it('原任务已被叠号清理时明确提示补录并停止，不创建替代任务', async () => {
  reply = { media: [] }
  status = 'done'
  await service.start(plan(['A']))
  await vi.advanceTimersByTimeAsync(4001)
  const job = service.view().jobs[0]
  vi.mocked(fetch).mockImplementationOnce(async (_, init) => {
    const { id } = JSON.parse(String(init?.body))
    return Response.json({ id, result: { isError: true, content: [{ text: '未找到任务「t-A」' }] } })
  })
  await vi.advanceTimersByTimeAsync(4000)
  expect(job.phase).toBe('review')
  expect(job.note).toMatch(/找不到原任务.*补录/)
  expect(service.view().pauseReason).toContain(job.note)
  const count = vi.mocked(fetch).mock.calls.length
  await vi.advanceTimersByTimeAsync(60000)
  expect(vi.mocked(fetch)).toHaveBeenCalledTimes(count)
  service.attachResult(job.id, job.taskId!, link, mp4)
  expect(job.phase).toBe('saved')
  expect(starts).toEqual(['A'])
})

it.each(['task', 'account', 'provider'])('拒绝 %s 不匹配的远端同步结果，不能保存另一任务媒体', async mismatch => {
  reply = { media: [] }
  status = 'done'
  await service.start(plan(['A']))
  await vi.advanceTimersByTimeAsync(4001)
  writeFileSync(join(cache, 'result.mp4'), mp4)
  vi.mocked(fetch).mockImplementation(async (_, init) => {
    const { id } = JSON.parse(String(init?.body))
    return Response.json({ id, result: { content: [{ text: JSON.stringify({ task_id: mismatch === 'task' ? 'other' : 't-A', account: { provider_id: mismatch === 'provider' ? 'other' : 'muse', account_uuid: mismatch === 'account' ? 'B' : 'A' }, status: 'done', media: [{ kind: 'video', local_path: join(cache, 'result.mp4'), url: link }] }) }] } })
  })
  await vi.advanceTimersByTimeAsync(12000)
  expect(service.view().jobs[0]).toMatchObject({ phase: 'review', taskId: 't-A' })
  expect(service.view().jobs[0].assetId).toBeUndefined()
  expect(service.view().jobs[0].downloadUrl).toBeUndefined()
  expect(starts).toEqual(['A'])
})

it('批次范围和暂停原因持久化，撤出项仍在汇总中但历史项不混入', async () => {
  const history = service.import('history.zip', zip('history'))
  const input = automaticPlan(3)
  await service.start(input)
  service.control('pause')
  restart()
  expect(service.view().scope).toEqual(input.scope)
  expect(service.view().scope).not.toContain(history.id)
  expect(service.view().pauseReason).toMatch(/手动暂停/)
  service.control('clearQueue')
  expect(service.view().jobs.filter(j => input.scope.includes(j.id)).every(j => episodeOutcome(j) === 'unsubmitted')).toBe(true)
  service.control('resume')
  expect(service.view().pauseReason).toBeUndefined()
  await vi.advanceTimersByTimeAsync(8000)
  expect(starts).toEqual([])
})

it('账号轮转后旧集禁止远端历史补拉，新集有独立前缀防止同提示开头串集', async () => {
  accounts = [account('A', 50)]
  await service.start(automaticPlan(2, 1))
  await vi.advanceTimersByTimeAsync(1)
  writeFileSync(join(cache, 'result.mp4'), mp4)
  status = 'done'
  await vi.advanceTimersByTimeAsync(4000)
  const previous = service.view().jobs.find(j => j.phase === 'saved')!
  expect(previous.localOnly).toBe(true)
  expect(starts).toEqual(['A', 'A'])
  const prompts = vi.mocked(fetch).mock.calls.map(([, init]) => JSON.parse(String(init?.body)).params).filter(p => p.name === 'diehao_start_task').map(p => p.arguments.prompt)
  expect(prompts[0].slice(0, 48)).not.toBe(prompts[1].slice(0, 48))
  const before = vi.mocked(fetch).mock.calls.length
  await vi.advanceTimersByTimeAsync(4000)
  const queries = vi.mocked(fetch).mock.calls.slice(before).map(([, init]) => JSON.parse(String(init?.body)).params).filter(p => p.name === 'diehao_get_task')
  expect(queries.every(p => p.arguments.sync_remote === false)).toBe(true)
  expect(previous.note).toMatch(/防串集/)
  restart()
  expect(service.view().jobs.find(j => j.id === previous.id)?.localOnly).toBe(true)
})

it('下载清单区分入库、仅链接、跳过、待核对和未提交，不含提示词或账号配置', () => {
  const phases = ['saved', 'linked', 'skipped', 'review', 'ready', 'queued', 'waiting_media'] as const
  const jobs: Episode[] = phases.map((phase, i) => ({ id: String(i), name: 'same.zip', phase, prompt: 'private prompt', images: ['private-image.png'], log: [], account: { id: 'private-account', name: 'private-name', remaining: 40 }, ...(phase === 'saved' ? { assetId: 'private-asset', downloadUrl: link } : {}) }))
  const manifest = episodeManifest(jobs, '测试暂停原因', { 0: '已导出' })
  const result = JSON.parse(manifest)
  expect(result.counts).toEqual({ saved: 1, linked: 1, skipped: 1, review: 1, unsubmitted: 2, active: 1 })
  expect(result.pauseReason).toBe('测试暂停原因')
  expect(result.episodes[0]).toMatchObject({ videoFile: episodeDownloadName(jobs[0]), downloadUrl: link, exportStatus: '已导出' })
  expect(result.episodes[1].videoFile).toBeUndefined()
  expect(result.notice).toMatch(/请勿公开/)
  expect(manifest).not.toMatch(/private-/)
  expect(manifest).not.toContain('private prompt')
  expect(episodeDownloadName(jobs[0])).not.toBe(episodeDownloadName(jobs[1]))
})

it('缓存外的本机文件、网络路径与伪视频均不能入库', () => {
  const outside = join(root, 'outside.mp4')
  const inside = join(cache, 'invalid.mp4')
  writeFileSync(outside, mp4)
  writeFileSync(inside, png)
  expect(() => readCachedMp4(cache, outside)).toThrow()
  expect(() => readCachedMp4(cache, '//example.invalid/video.mp4')).toThrow()
  expect(() => readCachedMp4(cache, inside)).toThrow()
})

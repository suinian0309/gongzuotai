import { useEffect, useRef, useState } from 'react'
import { ArrowSquareOut, ArrowsClockwise, CaretDown, FolderOpen, GithubLogo, Queue, Trash, Wallet } from '@phosphor-icons/react'
import { eligibleAccounts, episodeLabels as labels, episodeOutcome, outcomeLabels, episodeManifest, episodeDownloadName, type EpisodeOutcome, type AccountAction, type DiehaoAccountSettings, type EpisodeBatch, type Episode, type MuseAccount } from '../../../shared/diehao'
import { apiFetch } from '../hostClient/client'
import { assetUrl } from '../hostClient/library'
import { episodeArchives } from './episodeArchives'

type State = EpisodeBatch & { configured: boolean; blockedAccounts: MuseAccount[]; accountSettings: DiehaoAccountSettings; onlineAccounts?: MuseAccount[] }
const endpoint = '.muse.diehao'
const githubRepo = 'https://github.com/ldjx7/multi-agent-account-manager'
const describe = (a: MuseAccount) => `${a.name} · ${a.remaining === null ? '额度未知' : `余 ${a.remaining}%`}`
const post = <T,>(body: object) => apiFetch<T>(endpoint, { method: 'POST', body: JSON.stringify(body) })
const message = (e: unknown) => e instanceof Error ? e.message : '操作失败，请重试。'

export function DiehaoPanel({ close }: { close: () => void }) {
  const picker = useRef<HTMLInputElement>(null)
  const zipPicker = useRef<HTMLInputElement>(null)
  const [state, setState] = useState<State>({ jobs: [], configured: false, blockedAccounts: [], accountSettings: { disabled: [], removed: [] }, paused: false, floor: 20, concurrency: 2 })
  const [scope, setScope] = useState<string[] | null>(null)
  const [automatic, setAutomatic] = useState(false)
  const [accounts, setAccounts] = useState<MuseAccount[] | null>(null)
  const [removing, setRemoving] = useState('')
  const [choices, setChoices] = useState<Record<string, string>>({})
  const [key, setKey] = useState('')
  const [floor, setFloor] = useState(20)
  const [limit, setLimit] = useState(2)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [issues, setIssues] = useState<string[]>([])
  const [summary, setSummary] = useState('')
  const [exportStatus, setExportStatus] = useState('')
  const [copied, setCopied] = useState('')
  const [filter, setFilter] = useState<EpisodeOutcome | 'all'>('all')
  const pickOutput = (window as Window & { showDirectoryPicker?: (options: { mode: 'readwrite' }) => Promise<FileSystemDirectoryHandle> }).showDirectoryPicker
  const jobs = state.jobs.filter(j => !scope || scope.includes(j.id)).sort((a, b) => a.name.localeCompare(b.name, 'zh', { numeric: true }))
  const pending = jobs.filter(j => j.phase === 'ready')
  const queued = state.jobs.filter(j => j.phase === 'queued').length
  const executing = state.jobs.filter(j => ['polling', 'waiting_media', 'approval', 'submitting'].includes(j.phase))
  const running = executing.length
  const active = Boolean(queued || running)
  const auto = active ? state.automatic === true : automatic
  const validFloor = Number.isInteger(floor) && floor >= 1 && floor <= 100
  const blocked = new Set(state.blockedAccounts.map(a => a.id))
  const disabled = new Set(state.accountSettings.disabled)
  const removed = new Set(state.accountSettings.removed)
  const visibleAccounts = (accounts ?? []).filter(a => !removed.has(a.id))
  const removedAccounts = (accounts ?? []).filter(a => removed.has(a.id))
  const needsLogin = state.blockedAccounts.filter(a => !removed.has(a.id))
  const reserved = new Set(state.jobs.filter(j => j.phase === 'review' || (auto ? executing.includes(j) : j.phase !== 'skipped' && jobs.includes(j))).map(j => j.account?.id))
  const eligible = eligibleAccounts(visibleAccounts, floor).filter(a => !disabled.has(a.id) && !blocked.has(a.id) && !reserved.has(a.id))
  const assignments = pending.map(j => ({ id: j.id, accountId: choices[j.id] })).filter(r => eligible.some(a => a.id === r.accountId))
  const readyCount = auto ? pending.length : assignments.length
  const done = jobs.filter(j => j.assetId).length
  const recovering = state.jobs.filter(j => j.phase === 'saved' && j.mediaWaitUntil).length
  const recent = Boolean(scope && state.scope && scope.length === state.scope.length && scope.every(id => state.scope!.includes(id)))
  const pauseReason = state.paused && (recent || !scope) && jobs.some(j => j.phase === 'review' || j.phase === 'queued') ? state.pauseReason || '新提交已暂停，请检查待核对项后继续。' : undefined
  const shown = jobs.filter(j => filter === 'all' || episodeOutcome(j) === filter)

  useEffect(() => {
    let live = true
    apiFetch<State>(endpoint).then(s => {
      if (!live) return
      setState(s)
      setScope(s.scope ?? null)
      setAutomatic(s.automatic === true)
      setFloor(s.floor)
      setLimit(s.concurrency)
      if (s.onlineAccounts) setAccounts(s.onlineAccounts)
    }).catch(e => { if (live) setError(message(e)) })
    return () => { live = false }
  }, [])

  useEffect(() => {
    if ((!active && !recovering) || busy) return
    let live = true
    const timer = window.setInterval(() => {
      apiFetch<State>(endpoint).then(s => {
        if (!live) return
        setState(s)
        if (s.onlineAccounts) setAccounts(s.onlineAccounts)
      }).catch(e => { if (live) setError(message(e)) })
    }, 2500)
    return () => { live = false; window.clearInterval(timer) }
  }, [active, recovering, busy])

  async function run(label: string, fn: () => Promise<void>) {
    setBusy(label)
    setError('')
    try { await fn() } catch (e) { setError(message(e)) } finally { setBusy('') }
  }

  function connect() {
    setRemoving('')
    setChoices({})
    setAccounts(null)
    void run('正在同步账号…', async () => {
      const result = await post<{ accounts: MuseAccount[] }>({ action: 'connect', key: key.trim() })
      setAccounts(result.accounts)
      setKey('')
      setState(await apiFetch<State>(endpoint))
    })
  }

  function manageAccount(action: AccountAction, id: string) {
    void run('正在保存账号设置…', async () => {
      setState(await post<State>({ action, id, confirmed: action === 'removeAccount' }))
      setRemoving('')
      if (action === 'disableAccount' || action === 'removeAccount') {
        setChoices(current => Object.fromEntries(Object.entries(current).filter(([, accountId]) => accountId !== id)))
      }
    })
  }

  function downloadManifest() {
    const url = URL.createObjectURL(new Blob([episodeManifest(jobs, pauseReason)], { type: 'application/json;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `拍片哥-下载清单-${Date.now()}.json`
    a.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    setExportStatus(`已下载当前范围 ${jobs.length} 集的清单（不含视频文件），请勿公开其中的直链。`)
  }

  function exportVideos() {
    if (!pickOutput) return
    setExportStatus('')
    void run('正在导出成片和清单…', async () => {
      const dir = await pickOutput.call(window, { mode: 'readwrite' }).catch(e => {
        if (e.name !== 'AbortError') throw new Error('无法打开输出目录，请使用「下载清单」和逐集下载 MP4。')
      })
      if (!dir) { setExportStatus('已取消导出，未写入文件。'); return }
      let written = 0
      let skipped = 0
      const failed: string[] = []
      const exports: Record<string, string> = {}
      for (const job of jobs) {
        if (!job.assetId) continue
        const name = episodeDownloadName(job)
        try {
          const existing = await dir.getFileHandle(name).catch(e => { if (e.name !== 'NotFoundError') throw e })
          if (existing) { skipped++; exports[job.id] = '同名文件已存在，未覆盖；未核验原文件内容'; continue }
          const response = await fetch(assetUrl(job.assetId))
          if (!response.ok || !response.headers.get('content-type')?.startsWith('video/mp4') || !response.body) throw new Error()
          const file = await dir.getFileHandle(name, { create: true })
          await response.body.pipeTo(await file.createWritable())
          written++
          exports[job.id] = '已导出'
        } catch { failed.push(job.name); exports[job.id] = '导出失败，请逐集下载或改选空目录重试' }
      }
      let manifestStatus: string
      try {
        const name = `拍片哥-下载清单-${Date.now()}.json`
        const existing = await dir.getFileHandle(name).catch(e => { if (e.name !== 'NotFoundError') throw e })
        if (existing) throw new Error()
        const file = await dir.getFileHandle(name, { create: true })
        const stream = await file.createWritable()
        await stream.write(episodeManifest(jobs, pauseReason, exports))
        await stream.close()
        manifestStatus = '下载清单已保存。'
      } catch { manifestStatus = '清单写入失败，请点击「下载清单」单独保存。' }
      setExportStatus(`已导出 ${written} 集到 ${dir.name}，跳过同名文件 ${skipped} 个（未覆盖）。${manifestStatus}${failed.length ? `失败：${failed.join('、')}，请逐集下载或改选空目录重试。` : ''}`)
    })
  }

  function load(files: File[], directory: boolean) {
    if (!files.length) return
    setExportStatus('')
    const zips = files.filter(f => /\.zip$/i.test(f.name) && (!directory || f.webkitRelativePath.split('/').length <= 2))
      .sort((a, b) => a.name.localeCompare(b.name, 'zh', { numeric: true }))
    setIssues([])
    setSummary('')
    setChoices({})
    void run('读取剧集包…', async () => {
      if (!zips.length) throw new Error(directory ? '文件夹顶层没有 ZIP，请选择包含剧集包的目录。' : '未选中 ZIP，请选择一个或多个剧集压缩包。')
      const ids = new Set<string>()
      const errors: string[] = []
      for (const [i, file] of zips.entries()) {
        setBusy(`正在检查 ${i + 1}/${zips.length} · ${file.name}`)
        try {
          const episodes = await episodeArchives(file)
          for (const episode of episodes) {
            setBusy(`正在导入 ${episode.name}…`)
            try {
              if (episode.size > 40 * 1024 * 1024) throw new Error('单集 ZIP 不能超过 40 MiB。')
              const item = await apiFetch<Episode>(`${endpoint}?name=${encodeURIComponent(episode.name)}`, {
                method: 'POST', headers: { 'Content-Type': 'application/zip' }, body: episode,
              })
              if (ids.has(item.id) || item.name !== episode.name) errors.push(`${episode.name}：相同内容已合并到 ${item.name}`)
              ids.add(item.id)
            } catch (e) { errors.push(`${episode.name}：${message(e)}`) }
          }
        } catch (e) { errors.push(`${file.name}：${message(e)}`) }
      }
      setIssues(errors)
      setScope([...ids])
      setFilter('all')
      setAutomatic(true)
      setSummary(`${directory ? zips[0].webkitRelativePath.split('/')[0] : '所选文件'} · ${zips.length} 个 ZIP，识别 ${ids.size} 集`)
      setState(await apiFetch<State>(endpoint))
    })
  }

  async function copyLink(link: string) {
    try {
      await navigator.clipboard.writeText(link)
      setCopied(link)
    } catch {
      setError('复制失败，请右键点击「Muse 直链」复制链接地址。')
    }
  }

  function attachResult(job: Episode, form: HTMLFormElement) {
    const body = new FormData(form)
    body.set('id', job.id)
    body.set('taskId', job.taskId!)
    void run('正在补录原任务…', async () => {
      const file = body.get('video')
      if (file instanceof File && file.size > 63 * 1024 * 1024) throw new Error('补录文件不能超过 63 MiB，可单独保存链接。')
      setState(await apiFetch<State>(endpoint, { method: 'POST', body }))
      form.reset()
      form.closest('details')?.removeAttribute('open')
    })
  }

  function command(action: string, id?: string) {
    if (action === 'release' && !window.confirm('仅当已在叠号核实原任务没有生成且不会再执行时才可重置，否则可能重复扣费。确认重置？')) return
    void run('正在处理…', async () => {
      const data = action === 'start'
        ? { automatic: auto, scope: (auto ? pending : jobs).map(j => j.id), assignments: auto ? [] : assignments, floor, concurrency: limit, confirmed: true }
        : { id, confirmed: action === 'release' || action === 'restoreAccount' }
      const next = await post<State>({ action, ...data })
      setState(next)
      if (action === 'start') { setScope(next.scope ?? null); setFilter('all') }
      if (next.onlineAccounts) setAccounts(next.onlineAccounts)
      setChoices({})
    })
  }

  return <div className="pa-muse pa-dh">
    <section className="pa-muse__top">
      <div className="pa-muse__heading"><Queue size={28} aria-hidden="true" /><div>
        <h1 className="pa-muse__title">叠号批量生成</h1>
        <p className="pa-muse__subtitle">全自动智能调度 · 空闲账号复查余额后接下一集，也可手动指定账号</p>
        <p className="pa-muse__subtitle pa-dh__github">
          <GithubLogo size={15} aria-hidden="true" />
          通过本机叠号 MCP 扩展（127.0.0.1:19732）调度多个 Muse 账号，密钥只保存在本机；需先安装并开启叠号的 MCP 扩展，安装与使用见
          <a href={githubRepo} target="_blank" rel="noopener noreferrer">叠号 GitHub<ArrowSquareOut size={13} aria-hidden="true" /></a>
        </p>
      </div></div>
      <div className="pa-muse__submit-row">
        <a className="pa-btn" href={githubRepo} target="_blank" rel="noopener noreferrer"><GithubLogo size={18} aria-hidden="true" />叠号 GitHub</a>
        <button className="pa-btn" onClick={close} disabled={!!busy}>返回单条创作</button>
      </div>
    </section>
    <section className="pa-muse__panel">
      <div className="pa-muse__submit-row">
        <button className="pa-btn pa-btn--primary" disabled={!!busy || active} onClick={() => picker.current?.click()}><FolderOpen size={18} />选择剧集文件夹</button>
        <input type="file" multiple hidden ref={picker} disabled={!!busy || active} {...{ webkitdirectory: '' }} onChange={e => { load([...e.target.files ?? []], true); e.target.value = '' }} />
        <button className="pa-btn" disabled={!!busy || active} onClick={() => zipPicker.current?.click()}>选择 ZIP</button>
        <input type="file" accept=".zip,application/zip" multiple hidden ref={zipPicker} disabled={!!busy || active} onChange={e => { load([...e.target.files ?? []], false); e.target.value = '' }} />
        <span className="pa-dh__muted">{summary || '支持多个单集 ZIP，或一个包含多个剧集文件夹的总包'}</span>
        {!recent && state.scope?.length ? <button className="pa-btn" disabled={!!busy} onClick={() => { setScope(state.scope!); setFilter('all'); setSummary(''); setChoices({}) }}>最近批次</button> : null}
        {scope && <button className="pa-btn" disabled={!!busy || active} onClick={() => { setScope(null); setFilter('all'); setAutomatic(false); setSummary(''); setIssues([]); setChoices({}) }}>全部记录</button>}
      </div>
      <div className="pa-dh__settings">
        <label>叠号 MCP 配置或密钥<input type="password" autoComplete="off" placeholder={state.configured ? '已保存，留空继续使用' : '粘贴叠号复制的配置 JSON 或 MCP 密钥'} value={key} disabled={!!busy || active} onChange={e => { setKey(e.target.value); setAccounts(null); setChoices({}) }} /></label>
        <button className="pa-btn" disabled={!!busy} onClick={connect}><ArrowsClockwise size={17} />{key.trim() || !state.configured ? '连接并保存' : '刷新账号'}</button>
        <label>最低剩余 (%)<input type="number" min={1} max={100} disabled={active || !!busy} value={floor || ''} onChange={e => { setFloor(Number(e.target.value)); setChoices({}) }} /></label>
        <label>同时生成<select value={limit} disabled={active || !!busy} onChange={e => setLimit(Number(e.target.value))}>{[1, 2, 3, 4].map(n => <option key={n} value={n}>{n} 集</option>)}</select></label>
      </div>
      {!accounts ? <p className="pa-dh__muted">叠号 → MCP 扩展 → 开启并保存本地服务（19732）→ 复制 Claude / Codex 配置，粘贴到上方。无需开启 API 网关。</p> : <details className="pa-dh__accounts" onToggle={e => { if (!e.currentTarget.open) setRemoving('') }}>
        <summary>
          <Wallet size={19} aria-hidden="true" /><strong>查看账号余额</strong>
          <span>在线 {visibleAccounts.length} · 可分配 <b>{eligible.length}</b></span>
          <CaretDown size={16} aria-hidden="true" />
        </summary>
        <p className="pa-dh__muted">{active ? '批次执行或排队中，结束后可管理账号。' : '新账号默认启用。停用或删除后不再参与分配，仅影响本工作台。'} 剩余比例不代表可生成次数。</p>
        {visibleAccounts.length > 0 ? <div className="pa-dh__ledger">
          <div className="pa-dh__account pa-dh__columns" aria-hidden="true"><span>账号</span><span>剩余额度</span><span>分配状态</span><span>是否启用</span><span>操作</span></div>
          {visibleAccounts.map(a => {
            const enabled = !disabled.has(a.id) && !blocked.has(a.id)
            const low = a.remaining !== null && a.remaining < floor
            const status = blocked.has(a.id) ? '需登录' : !enabled ? '已停用' : reserved.has(a.id) ? '已占用' : a.remaining === null ? '额度未知' : low ? '低于下限' : '可分配'
            return <div className="pa-dh__account" key={a.id} data-enabled={enabled}>
              <strong className="pa-dh__name">{a.name}</strong>
              <div className="pa-dh__quota" data-low={low}>
                <span aria-hidden="true"><i style={{ width: `${a.remaining ?? 0}%` }} /></span>
                <b>{a.remaining === null ? '未知' : `${a.remaining}%`}</b>
              </div>
              <span className="pa-dh__availability" data-status={status}>{status}</span>
              <button className="pa-dh__switch" role="switch" aria-checked={enabled} aria-label={`启用账号 ${a.name}`} disabled={!!busy || active || blocked.has(a.id)} onClick={() => manageAccount(enabled ? 'disableAccount' : 'enableAccount', a.id)}>
                <span aria-hidden="true" />{enabled ? '启用' : '停用'}
              </button>
              <button className="pa-dh__remove" aria-label={`删除账号 ${a.name}`} disabled={!!busy || active} onClick={() => setRemoving(removing === a.id ? '' : a.id)}><Trash size={16} aria-hidden="true" />删除</button>
              {removing === a.id && <div className="pa-dh__confirm">
                <span>仅从工作台删除「{a.name}」，不影响叠号和历史任务。</span>
                <button className="pa-btn" disabled={!!busy} onClick={() => setRemoving('')}>取消</button>
                <button className="pa-btn" disabled={!!busy || active} onClick={() => manageAccount('removeAccount', a.id)}>确认删除</button>
              </div>}
            </div>
          })}
        </div> : <p className="pa-dh__muted">{removedAccounts.length ? '当前列表为空，可在下方恢复已删除账号。' : '未找到在线的视频账号，请在叠号登录后刷新。'}</p>}
        {removedAccounts.length > 0 && <details className="pa-dh__removed">
          <summary>已删除 · {removedAccounts.length}</summary>
          {removedAccounts.map(a => <div key={a.id} className="pa-muse__submit-row">
            <span>{a.name}</span>
            <button className="pa-btn" disabled={!!busy || active} aria-label={`恢复账号 ${a.name}`} onClick={() => manageAccount('undoRemoveAccount', a.id)}>恢复到列表</button>
          </div>)}
        </details>}
      </details>}
      {needsLogin.length > 0 && <details open>
        <summary>需重新登录 · {needsLogin.length} 个账号</summary>
        <p className="pa-dh__muted">重置任务、刷新账号或重启不会解除停用。请先在叠号重新登录，再恢复使用；在线状态不代表视频授权已恢复。</p>
        {needsLogin.map(a => <div className="pa-muse__submit-row" key={a.id}>
          <span>{a.name}</span>
          <button className="pa-btn" disabled={!!busy || active} onClick={() => command('restoreAccount', a.id)}>已重新登录，恢复使用</button>
        </div>)}
      </details>}
    </section>
    {busy && <div role="status" className="pa-dh__muted">{busy}</div>}
    {error && <p className="pa-muse__error" role="alert">{error}</p>}
    {issues.length > 0 && <details open><summary>导入提示 · {issues.length}</summary>{issues.map((s, i) => <p key={i}>{s}</p>)}</details>}
    {jobs.length > 0 && <section className="pa-muse__panel pa-dh__report" aria-label="批次结果汇总">
      <div className="pa-muse__submit-row">
        <h2 className="pa-muse__panel-title">{!scope ? '全部记录汇总' : recent ? '最近批次汇总' : '所选剧集汇总'}</h2>
        <span className="pa-dh__muted">{done === jobs.length ? '成片已全部入库' : jobs.some(j => episodeOutcome(j) === 'active') ? '原任务执行中' : jobs.some(j => j.phase === 'queued') ? '仍有排队剧集' : jobs.some(j => j.phase === 'ready') ? '仍有未提交剧集' : '本批已结束，仍有结果待处理'}{jobs.some(j => j.assetId && j.mediaWaitUntil) ? ' · 正在补拉直链' : ''}</span>
      </div>
      <div className="pa-dh__totals" role="group" aria-label="按结果筛选剧集">
        <button className="pa-btn" aria-pressed={filter === 'all'} disabled={!!busy} onClick={() => setFilter('all')}><b>{jobs.length}</b>全部</button>
        {(Object.keys(outcomeLabels) as EpisodeOutcome[]).map(key => <button className="pa-btn" key={key} aria-pressed={filter === key} disabled={!!busy} onClick={() => setFilter(key)}><b>{jobs.filter(j => episodeOutcome(j) === key).length}</b>{outcomeLabels[key]}</button>)}
      </div>
      {pauseReason && <p className="pa-dh__pause" role="status"><strong>暂停原因</strong> · {pauseReason}</p>}
      {jobs.some(j => !j.assetId && ['review', 'linked', 'skipped'].includes(j.phase)) && <p className="pa-dh__muted">点击分类集中处理；先「同步原任务」，仍无结果时展开「补录原任务结果」。不会重新生成或自动换号。</p>}
      <div className="pa-muse__submit-row">
        <button className="pa-btn pa-btn--primary" disabled={!!busy || !done || !pickOutput} onClick={exportVideos}>导出成片和清单</button>
        <button className="pa-btn" disabled={!!busy} onClick={downloadManifest}>下载清单</button>
        <small>导出当前范围全部 {done} 集已入库视频，不受状态筛选影响；不会覆盖同名文件。</small>
      </div>
      <p className="pa-dh__muted">清单含剧集状态、暂停原因和已有直链，可能带临时下载令牌；仅在本地保存，请勿公开。</p>
      {!pickOutput && <p className="pa-dh__muted">当前环境不支持选择输出目录，请先下载清单，再使用每集的「下载 MP4」。</p>}
      {exportStatus && <p role="status">{exportStatus}</p>}
    </section>}
    <section className="pa-muse__panel">
      <div className="pa-muse__submit-row">
        <h2 className="pa-muse__panel-title">剧集清单 · {done}/{jobs.length} 已入库</h2>
        {!!pending.length && !active && <div className="pa-dh__mode" role="group" aria-label="账号分配方式">
          <button className="pa-btn" aria-pressed={auto} disabled={!!busy} onClick={() => { setAutomatic(true); setChoices({}) }}>全自动智能调度</button>
          <button className="pa-btn" aria-pressed={!auto} disabled={!!busy} onClick={() => setAutomatic(false)}>手动指定</button>
        </div>}
        {!!pending.length && !active && !auto && <button className="pa-btn" disabled={!!busy || !eligible.length || !validFloor} onClick={() => setChoices(Object.fromEntries(pending.slice(0, eligible.length).map((j, i) => [j.id, eligible[i].id])))}>按低余额优先分配</button>}
        {active && <span role="status">{auto && '智能调度 · '}{running} 执行中 · {queued} 等待{state.paused ? ' · 已暂停新提交' : ''}</span>}
        {!!queued && <><button className="pa-btn" disabled={!!busy} onClick={() => command(state.paused ? 'resume' : 'pause')}>{state.paused ? '继续队列' : '暂停提交'}</button><button className="pa-btn" disabled={!!busy} onClick={() => command('clearQueue')}>撤出未提交项</button></>}
      </div>
      {!jobs.length && <p className="pa-dh__muted">尚无可用剧集。导入只在本机解析，不会消耗 Muse 额度。</p>}
      {!active && pending.length > 0 && <div className="pa-dh__launch">
        <div>
          <strong>{auto ? `按集顺序自动分配 ${readyCount} 集` : `已指定 ${readyCount} / ${pending.length} 集`}</strong>
          <p className="pa-dh__muted">{auto ? '达标账号按低余额优先，每个账号同时只做一集。完成后复查余额，无可用账号时暂停。' : '仅提交已指定账号的剧集，每个账号本批只用一次。'}</p>
          <p className="pa-dh__muted">{!state.configured || key.trim() ? '请先连接并保存叠号配置。' : !validFloor ? '最低剩余请输入 1–100 的整数。' : !auto && !accounts ? '请先刷新账号。' : '生成将消耗额度，请关闭叠号自动换号。成片同时索要 MP4 和免登录直链。'}</p>
        </div>
        <button className="pa-btn pa-btn--primary" disabled={!!busy || !state.configured || !!key.trim() || !readyCount || !validFloor} onClick={() => command('start')}>开始生成 {readyCount} 集</button>
      </div>}
      {filter !== 'all' && !shown.length && <p className="pa-dh__muted">当前范围没有「{outcomeLabels[filter]}」剧集。</p>}
      {shown.map(j => <div className="pa-dh__row" key={j.id}>
        <details><summary><strong>{j.name}</strong><small>{j.images.length} 张主图 · {j.prompt.length} 字符</small></summary>
          <p>{j.images.join('、')}</p><pre>{j.prompt}</pre>{j.taskId && <p>叠号任务：{j.taskId}</p>}
          <strong>执行记录</strong>
          {j.log.map((l, i) => <small key={i}>{new Date(l.time).toLocaleString()} · {labels[l.phase]} {l.note}</small>)}
        </details>
        {j.phase === 'ready' && !auto ? <select aria-label={`${j.name} 的账号`} value={choices[j.id] || ''} disabled={active || !!busy || !eligible.length} onChange={e => setChoices({ ...choices, [j.id]: e.target.value })}>
          <option value="">不提交</option>{eligible.map(a => <option key={a.id} value={a.id} disabled={assignments.some(row => row.accountId === a.id && row.id !== j.id)}>{describe(a)}</option>)}
        </select> : <span>{j.account?.name ?? (auto && j.phase === 'queued' ? '等待空闲账号' : auto && j.phase === 'ready' ? '自动分配' : '')}</span>}
        <div className="pa-muse__submit-row"><strong data-phase={j.phase}>{choices[j.id] && j.phase === 'ready' ? '已分配' : labels[j.phase]}</strong>
          {['review', 'skipped', 'linked', 'saved'].includes(j.phase) && <>
            {j.taskId && !j.mediaWaitUntil && <button disabled={!!busy || running > 0 || (!!queued && !state.paused)} className="pa-btn" onClick={() => command('recheck', j.id)}>同步原任务</button>}
            {!j.assetId && !j.downloadUrl && <button disabled={!!busy || running > 0 || (!!queued && !state.paused)} className="pa-btn" onClick={() => command('release', j.id)}>核对后重置</button>}
          </>}
        </div>
        {(j.assetId || j.downloadUrl) && <div className="pa-dh__delivery pa-muse__submit-row">
          {j.assetId && <a className="pa-btn" href={assetUrl(j.assetId)} download={episodeDownloadName(j)}>下载 MP4</a>}
          {j.downloadUrl ? <>
            <a className="pa-btn" href={j.downloadUrl} target="_blank" rel="noreferrer noopener">Muse 直链</a>
            <button className="pa-btn" onClick={() => void copyLink(j.downloadUrl!)}>{copied === j.downloadUrl ? '已复制链接' : '复制链接'}</button>
            <small>持链接者可下载，链接可能过期。</small>
          </> : <small>尚未收到 Muse 直链</small>}
        </div>}
        {j.note && <span className="pa-dh__note">{j.note}</span>}
        {j.mediaWaitUntil && <small className="pa-dh__delivery">仅查询原任务，自动复查至 {new Date(j.mediaWaitUntil).toLocaleTimeString()}；不会重新生成，可提前补录成片。</small>}
        {j.taskId && ['waiting_media', 'review', 'linked', 'saved', 'skipped'].includes(j.phase) && <details className="pa-dh__delivery">
          <summary>{j.assetId && j.downloadUrl ? '更新直链' : '补录原任务结果'}</summary>
          <form onSubmit={e => { e.preventDefault(); attachResult(j, e.currentTarget) }}>
            <small>只补录本集已有结果，不会重新生成。可在 Muse 原会话索要无需登录的 MP4 下载直链。</small>
            <label>Muse 下载直链<input name="url" type="url" autoComplete="off" placeholder={j.downloadUrl ? '留空保留原链接' : '粘贴 muse.ai/files/ 下的 HTTPS 视频链接'} /></label>
            {!j.assetId && <label>已下载的 MP4（最多 63 MiB）<input name="video" type="file" accept="video/mp4,.mp4" /></label>}
            <button className="pa-btn" disabled={!!busy}>保存结果</button>
          </form>
        </details>}
      </div>)}
      {active && <p className="pa-dh__muted">离开此页仍会执行。暂停或撤出队列不会取消已提交的任务。</p>}
    </section>
  </div>
}

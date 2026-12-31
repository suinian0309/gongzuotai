import type { DiehaoBatch } from '../../muse/DiehaoBatch'
import { BatchError } from '../../muse/DiehaoMcp'
import { ComicError } from '../../comicgen/types'
import { error, json, type RegisterRoute } from './shared'

export function registerDiehaoRoutes(service: DiehaoBatch, register: RegisterRoute, localVideoOnly = false) {
  register('/api/paipiange.muse.diehao', ['GET', 'POST'], async req => {
    try {
      if (req.method === 'GET') return json(service.view())
      const type = req.headers.get('content-type')?.split(';')[0]
      if (type === 'application/zip') {
        const name = new URL(req.url).searchParams.get('name') ?? ''
        return json(service.import(name, Buffer.from(await req.arrayBuffer())))
      }
      if (type === 'multipart/form-data') {
        const form = await req.formData()
        const video = form.get('video')
        const data = video instanceof Blob && video.size ? Buffer.from(await video.arrayBuffer()) : undefined
        service.attachResult(String(form.get('id')), String(form.get('taskId')), String(form.get('url') ?? '').trim(), data)
        return json(service.view())
      }
      if (type !== 'application/json') return error('请提交 ZIP、成片或 JSON。', 415)
      const input = await req.json().catch(() => null)
      if (localVideoOnly && ['start', 'resume', 'release', 'recheck'].includes(input?.action)) return error('独立版不提交远程视频任务，可补录已有成片', 409)
      switch (input?.action) {
        case 'connect':
          if (input.key !== undefined && typeof input.key !== 'string') return error('密钥格式无效。')
          return json({ accounts: await service.connect(input.key?.trim()) })
        case 'start': await service.start(input); break
        case 'enableAccount': case 'disableAccount': case 'removeAccount': case 'undoRemoveAccount':
          if (typeof input.id !== 'string' || !input.id.trim()) return error('请选择有效的叠号账号。')
          if (input.action === 'removeAccount' && input.confirmed !== true) return error('请确认从工作台删除该账号。')
          service.manageAccount(input.action, input.id)
          break
        case 'restoreAccount':
          if (input.confirmed !== true || typeof input.id !== 'string' || !input.id.trim()) return error('请先在叠号重新登录，再确认恢复该账号。')
          await service.restoreAccount(input.id)
          break
        case 'release':
          if (input.confirmed !== true) return error('请先确认原任务未生成。')
          service.control('release', input.id)
          break
        case 'pause': case 'resume': case 'clearQueue': case 'recheck':
          service.control(input.action, input.id)
          break
        default: return error('未知的叠号操作。')
      }
      return json(service.view())
    } catch (err) {
      if (err instanceof BatchError || err instanceof ComicError) return error(err.message)
      return error('处理失败，请检查剧集包、主图格式与本地存储空间。')
    }
  })
}

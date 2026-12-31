export type Operation = 'models' | 'chat' | 'image' | 'edit' | 'video' | 'status' | 'content'
export type ReferenceImage = {name: string; type: string; base64: string}
export type RequestData = { op: Operation; key: string; id?: string; body?: Record<string, unknown>; images?: ReferenceImage[] }
export type Result = {
  data?: { id?: string; b64_json?: string; url?: string }[]
  choices?: { message?: { content?: string } }[]
  id?: string; status?: string; url?: string; video_url?: string
  error?: { message?: string } | string
}
export type Transport = (query: RequestData) => Promise<Result>
declare const __STUDIO_URL__: string
export const endpoint = typeof __STUDIO_URL__ === 'undefined' ? '' : __STUDIO_URL__
export const MAX_REFERENCE_IMAGES = 4
export const MAX_REFERENCE_FILE_BYTES = 4 * 1024 * 1024
export const MAX_REFERENCE_TOTAL_BYTES = 8 * 1024 * 1024
const EDIT_FIELDS = new Set(['model','prompt','size','n','quality','response_format','background','output_format','output_compression','moderation','input_fidelity','complexity','user'])

export function route(op: Operation, id = '') {
  switch (op) {
    case 'models': return '/models'
    case 'chat': return '/chat/completions'
    case 'image': return '/images/generations'
    case 'edit': return '/images/edits'
    case 'video': return '/videos'
    case 'status':
    case 'content':
      if (!/^[a-zA-Z0-9_-]{1,256}$/.test(id)) throw Error('无效的视频任务 ID')
      return '/videos/' + id + (op === 'content' ? '/content' : '')
    default: throw Error('未知请求类型')
  }
}

function imageExtension(bytes: Buffer, type: string) {
  if (type==='image/png' && bytes.length>=8 && bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return 'png'
  if (type==='image/jpeg' && bytes.length>=3 && bytes[0]===255 && bytes[1]===216 && bytes[2]===255) return 'jpg'
  if (type==='image/webp' && bytes.length>=12 && bytes.subarray(0,4).toString('ascii')==='RIFF' && bytes.subarray(8,12).toString('ascii')==='WEBP') return 'webp'
  throw Error('参考图只支持真实的 PNG、JPEG 或 WebP 文件')
}
function editForm(body: Record<string, unknown>|undefined, images: ReferenceImage[]|undefined): FormData {
  if (!Array.isArray(images) || !images.length || images.length > MAX_REFERENCE_IMAGES) throw Error('请选择 1 至 4 张参考图')
  if (typeof body?.model!=='string' || !body.model.trim() || typeof body?.prompt!=='string' || !body.prompt.trim()) throw Error('请选择模型并输入编辑提示词')
  const form = new FormData()
  for (const [field,value] of Object.entries(body)) {
    if (!EDIT_FIELDS.has(field) || (typeof value!=='string' && typeof value!=='number' && typeof value!=='boolean') || typeof value==='number'&&!Number.isFinite(value)) throw Error('不支持的图像编辑选项')
    const text = String(value)
    if (text.length>32768 || (field==='n' && text!=='1')) throw Error('图像编辑仅支持单张输出，字段过长或无效')
    form.append(field,text)
  }
  let total=0
  for (const [index,image] of images.entries()) {
    if (!image || typeof image.base64!=='string' || image.base64.length>Math.ceil(MAX_REFERENCE_FILE_BYTES/3)*4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(image.base64) || image.base64.length%4!==0) throw Error('参考图超过限制或不是有效的 Base64')
    const bytes=Buffer.from(image.base64,'base64')
    if (!bytes.length || bytes.length>MAX_REFERENCE_FILE_BYTES || bytes.toString('base64')!==image.base64) throw Error('参考图超过 4 MiB 或格式无效')
    total+=bytes.length
    if (total>MAX_REFERENCE_TOTAL_BYTES) throw Error('参考图合计超过 8 MiB')
    const ext=imageExtension(bytes,image.type)
    // Derive a safe filename. Never forward a browser-supplied path or header delimiters.
    form.append(images.length===1?'image':'image[]',new Blob([new Uint8Array(bytes)],{type:image.type}),'reference-'+(index+1)+'.'+ext)
  }
  return form
}

export async function relay(base: string, input: RequestData): Promise<Result> {
  const {op,key,id,body,images} = input
  if (!base || new URL(base).protocol !== 'https:') throw Error('服务端未配置 HTTPS 中转地址')
  if (!key?.trim()) throw Error('请输入 API Key')
  const path = route(op,id)
  const post = ['chat','image','edit','video'].includes(op)
  if (op!=='edit' && images!==undefined) throw Error('参考图仅用于图片编辑')
  const response = await fetch(base + path, {
    method:post?'POST':'GET', redirect:'error', signal:AbortSignal.timeout(240000),
    headers:op==='edit'?{Authorization:'Bearer '+key}:{Authorization:'Bearer '+key, 'Content-Type':'application/json'},
    body:op==='edit'?editForm(body,images):post?JSON.stringify(body):undefined
  })
  if (!response.ok) throw Error('中转站 HTTP '+response.status)
  if (op==='content') {
    if (!response.headers.get('content-type')?.startsWith('video/mp4')) throw Error('返回的文件不是 MP4')
    const chunks:Buffer[]=[]
    let length=0
    const reader=response.body!.getReader()
    for (;;) {
      const next=await reader.read()
      if(next.done) break
      length+=next.value.length
      if(length>32*1024*1024){await reader.cancel();throw Error('视频超过 32 MB 预览限制')}
      chunks.push(Buffer.from(next.value))
    }
    if(!length) throw Error('视频内容为空')
    return {url:'data:video/mp4;base64,'+Buffer.concat(chunks).toString('base64')}
  }
  return await response.json() as Result
}

export type Operation = 'models' | 'chat' | 'image' | 'video' | 'status' | 'content'
export type RequestData = { op: Operation; key: string; id?: string; body?: Record<string, unknown> }
export type Result = {
  data?: { id?: string; b64_json?: string; url?: string }[]
  choices?: { message?: { content?: string } }[]
  id?: string; status?: string; url?: string; video_url?: string
  error?: { message?: string } | string
}
export type Transport = (query: RequestData) => Promise<Result>
declare const __STUDIO_URL__: string
export const endpoint = typeof __STUDIO_URL__ === 'undefined' ? '' : __STUDIO_URL__

export function route(op: Operation, id = '') {
  switch (op) {
    case 'models': return '/models'
    case 'chat': return '/chat/completions'
    case 'image': return '/images/generations'
    case 'video': return '/videos'
    case 'status':
    case 'content':
      if (!/^[a-zA-Z0-9_-]{1,256}$/.test(id)) throw Error('无效的视频任务 ID')
      return '/videos/' + id + (op === 'content' ? '/content' : '')
    default: throw Error('未知请求类型')
  }
}

export async function relay(base: string, input: RequestData): Promise<Result> {
  const {op,key,id,body} = input
  if (!base || new URL(base).protocol !== 'https:') throw Error('构建未配置 HTTPS 中转地址')
  if (!key?.trim()) throw Error('请先输入 API Key')
  const post = ['chat','image','video'].includes(op)
  const response = await fetch(base + route(op,id), {
    method:post?'POST':'GET', redirect:'error', signal:AbortSignal.timeout(240000),
    headers:{Authorization:'Bearer '+key, 'Content-Type':'application/json'},
    body:post?JSON.stringify(body):undefined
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
      if(length>32*1024*1024){await reader.cancel();throw Error('视频超过 32 MB 预览上限')}
      chunks.push(Buffer.from(next.value))
    }
    if(!length) throw Error('视频内容为空')
    return {url:'data:video/mp4;base64,'+Buffer.concat(chunks).toString('base64')}
  }
  return await response.json() as Result
}

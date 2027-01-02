/** Dedicated Web canvas project payload. This contains creative structure, never a runtime or media archive. */
import type {ProjectArchive} from '../ProjectTransfer'
import {canvasId,decodeCanvas,type CanvasDraft} from './WebCanvasModel'
import {compileCanvasRun} from './WebCanvasRun'
export const canvasProjectByteLimit=1024*1024
export type CanvasProjectDocument={kind:'canvas';schema:1;graph:CanvasDraft}
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v)
const fields=(v:Record<string,unknown>,list:string[])=>Object.keys(v).every(key=>list.includes(key))
const validId=(v:unknown):v is string=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(v)
const safeTime=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>0
const forbidden=/(?:\b(?:sk-(?:proj-)?[A-Za-z0-9_-]{8,}|aat\.[A-Za-z0-9_-]{12,}|art_[A-Za-z0-9_-]{12,}|Bearer\s+|(?:api[_-]?key|access[_-]?token|refresh[_-]?token|token|password|cookie|authorization)\s*[:=])|<\s*(?:script|iframe|object|embed|svg)\b|\b(?:javascript|vbscript|file|blob|data)\s*:|(?:https?:)?\/\/[^\s]+)/i
function plain(s:string){if(forbidden.test(s))throw Error('账户画布不能包含疑似凭据、远程地址、嵌入资源或活动内容。');return s}
function accountGraph(input:unknown):CanvasDraft{
 if(!record(input)||!Array.isArray(input.nodes)||input.nodes.some(n=>!record(n)||n.kind!=='text'||'image' in n||n.action==='model'))
  throw Error('账户画布只支持本机文字和整理步骤；图片和待授权模型节点必须先移除。原图不会被修改。')
 const doc=decodeCanvas(input)
 if(!doc.title.trim()||doc.title!==doc.title.trim())throw Error('请输入有效的画布名称。')
 plain(doc.title)
 for(const n of doc.nodes){plain(n.title);plain(n.text)}
 compileCanvasRun(doc)
 return doc
}
export function validateCanvasProjectArchive(v:unknown):ProjectArchive{
 if(!record(v)||!fields(v,['format','version','project','works','excludedJobs'])||v.format!=='kejicode.studio.project'||v.version!==1||
    !Array.isArray(v.works)||v.works.length!==0||v.excludedJobs!==0)throw Error('无效的专用账户画布工程包。')
 const p=v.project
 if(!record(p)||!fields(p,['id','type','title','createdAt','updatedAt','stages','document'])||p.type!=='canvas'||!validId(p.id)||
    !safeTime(p.createdAt)||!safeTime(p.updatedAt)||p.updatedAt<p.createdAt||
    !Array.isArray(p.stages)||p.stages.length!==0)throw Error('专用账户画布工程字段无效。')
 const d=p.document
 if(!record(d)||!fields(d,['kind','schema','graph'])||d.kind!=='canvas'||d.schema!==1)throw Error('不支持的账户画布文档版本。')
 const graph=accountGraph(d.graph)
 if(p.title!==graph.title)throw Error('画布与工程名称不一致。')
 const document:CanvasProjectDocument={kind:'canvas',schema:1,graph}
 const a:ProjectArchive={format:'kejicode.studio.project',version:1,project:{id:p.id,type:'canvas',title:graph.title,createdAt:p.createdAt,updatedAt:p.updatedAt,stages:[],document},works:[],excludedJobs:0}
 if(new TextEncoder().encode(JSON.stringify(a)).byteLength>canvasProjectByteLimit)throw Error('账户画布包超过1 MiB，请精简文字。')
 return a
}
export function prepareCanvasProject(document:CanvasDraft,includeText:boolean,identity:{id:string;createdAt:number;updatedAt:number}){
 // Refuse unsupported nodes before constructing a text-only copy; no image/model data travels.
 if(document.nodes.some(n=>n.kind!=='text'||n.image!==undefined||n.action==='model'))throw Error('当前画布含图片或待授权模型步骤，不能保存到账户。请保留本机版，并另建纯文字副本。')
 const graph:CanvasDraft={...document,title:document.title.trim(),nodes:document.nodes.map(n=>({...n,...(!includeText?{text:''}:{})}))}
 const value=validateCanvasProjectArchive({format:'kejicode.studio.project',version:1,project:{...identity,type:'canvas',title:graph.title,stages:[],document:{kind:'canvas',schema:1,graph}},works:[],excludedJobs:0})
 return {archive:value,raw:JSON.stringify(value)}
}
export function graphOfCanvasArchive(archive:ProjectArchive){
 const a=validateCanvasProjectArchive(archive)
 return (a.project.document as CanvasProjectDocument).graph
}
/** Restoring is an independent editable copy; source graph IDs do not match any local run receipt. */
export function freshCanvasFromAccount(archive:ProjectArchive):CanvasDraft{
 const graph=graphOfCanvasArchive(archive),used=new Set([...graph.nodes.map(n=>n.id),...graph.edges.map(e=>e.id)])
 const fresh=()=>{for(let i=0;i<20;i++){const id=canvasId();if(!used.has(id)){used.add(id);return id}}throw Error('未能生成独立的本机画布标识。')}
 const ids=new Map(graph.nodes.map(n=>[n.id,fresh()]))
 return decodeCanvas({...graph,nodes:graph.nodes.map(n=>({...n,id:ids.get(n.id)!})),edges:graph.edges.map(e=>({...e,id:fresh(),source:ids.get(e.source)!,target:ids.get(e.target)!}))})
}

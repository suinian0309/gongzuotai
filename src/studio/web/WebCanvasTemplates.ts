/** Reusable graph recipes; no source image bytes, accounts, provider jobs or run receipts. */
import {blankCanvas,canvasId,decodeCanvas,serializeCanvas,type CanvasDraft,type CanvasDraftNode} from './WebCanvasModel'
import {compileCanvasRun} from './WebCanvasRun'

export const templateByteLimit=512*1024
type TemplateInput={name:string;includeText:boolean;selectedIds?:string[]}
export type CanvasTemplate={format:'kejicode.canvas.template';version:1;name:string;document:CanvasDraft}
const bytes=(v:string)=>new TextEncoder().encode(v).byteLength
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v)
const validKeys=(v:Record<string,unknown>,keys:string[])=>Object.keys(v).every(k=>keys.includes(k))
const suspect=/\b(?:sk-(?:proj-)?[A-Za-z0-9_-]{16,}|Bearer\s+[A-Za-z0-9._~-]{12,}|(?:api[_-]?key|access[_-]?token|refresh[_-]?token|password|cookie|authorization)\s*[:=]\s*["']?\S{4,})/i
function recipeText(s:string){
 if(suspect.test(s))throw Error('模板文字疑似包含凭据，请移除后重试。')
 return s
}
function templateName(v:unknown){
 if(typeof v!=='string'||!v.trim()||v.length>100)throw Error('请输入不超过100字符的模板名称。')
 return recipeText(v.trim())
}
function checkedTemplate(v:unknown):CanvasTemplate{
 if(!object(v)||!validKeys(v,['format','version','name','document'])||v.format!=='kejicode.canvas.template'||v.version!==1)throw Error('不是此版本支持的工作流模板包。')
 const name=templateName(v.name),d=v.document
 if(!object(d)||!Array.isArray(d.nodes)||d.nodes.some(n=>!object(n)||n.kind!=='text'||'image' in n))
  throw Error('模板只允许文字和占位节点，不得包含图像或外部素材。')
 const doc=decodeCanvas(d)
 if(doc.title!==name)throw Error('模板正文和名称不一致。')
 for(const n of doc.nodes){
  recipeText(n.title);recipeText(n.text)
  if(n.action==='model'&&n.text)throw Error('待授权模型步骤只能保留空白占位，不能附带其提示词。')
 }
 // Require a genuine editable DAG, not a cyclic recipe that can never run.
 compileCanvasRun(doc)
 return {format:'kejicode.canvas.template',version:1,name,document:doc}
}
export function serializeCanvasTemplate(v:CanvasTemplate){
 const raw=JSON.stringify(checkedTemplate(v))
 if(bytes(raw)>templateByteLimit)throw Error('模板超过512 KiB；请选用部分节点或清空长文。')
 return raw
}
export function parseCanvasTemplate(raw:string){
 if(raw.length>templateByteLimit||bytes(raw)>templateByteLimit)throw Error('模板超过512 KiB，未读取。')
 let v:unknown;try{v=JSON.parse(raw)}catch{throw Error('模板文件不是完整的 JSON。')}
 return checkedTemplate(v)
}
export function prepareCanvasTemplate(current:CanvasDraft,input:TemplateInput):{recipe:CanvasTemplate;imagesExcluded:number;modelsEmptied:number}{
 const name=templateName(input.name),chosen=input.selectedIds?new Set(input.selectedIds):undefined
 const sources=current.nodes.filter(n=>!chosen||chosen.has(n.id)),ids=new Set(sources.map(n=>n.id))
 if(!sources.length||chosen&&sources.length!==chosen.size)throw Error('请先选择有效的画布节点。')
 let imagesExcluded=0,modelsEmptied=0
 const nodes:CanvasDraftNode[]=sources.map(n=>{
  if(n.kind==='image')imagesExcluded++
  if(n.action==='model')modelsEmptied++
  // Never copy the image property or a model prompt. Other text is an explicit opt-in.
  return {id:n.id,kind:'text',title:n.kind==='image'?('素材说明：'+n.title).slice(0,120):n.title,
   text:input.includeText&&n.action!=='model'?n.text:'',action:n.action,position:{...n.position},width:n.width,height:n.height}
 })
 const recipe:CanvasTemplate={format:'kejicode.canvas.template',version:1,name,
  document:{...blankCanvas(),title:name,nodes,edges:current.edges.filter(e=>ids.has(e.source)&&ids.has(e.target)).map(e=>({...e}))}}
 return {recipe:parseCanvasTemplate(serializeCanvasTemplate(recipe)),imagesExcluded,modelsEmptied}
}
/** Apply as a fully editable independent copy. Every imported node/edge gets a fresh ID. */
export function applyCanvasTemplate(current:CanvasDraft,recipe:CanvasTemplate):CanvasDraft{
 const template=checkedTemplate(recipe).document,used=new Set([...current.nodes.map(n=>n.id),...current.edges.map(e=>e.id)])
 const fresh=()=>{for(let i=0;i<20;i++){const id=canvasId();if(!used.has(id)){used.add(id);return id}}throw Error('无法创建不重复的模板标识。')}
 const ids=new Map(template.nodes.map(n=>[n.id,fresh()])),left=Math.min(...template.nodes.map(n=>n.position.x)),top=Math.min(...template.nodes.map(n=>n.position.y))
 const below=Math.max(0,...current.nodes.map(n=>n.position.y+n.height))+100
 const nodes=template.nodes.map(n=>({...n,id:ids.get(n.id)!,position:{x:50+n.position.x-left,y:below+n.position.y-top}}))
 const edges=template.edges.map(e=>({id:fresh(),source:ids.get(e.source)!,target:ids.get(e.target)!}))
 const next={...current,nodes:[...current.nodes,...nodes],edges:[...current.edges,...edges]}
 return decodeCanvas(JSON.parse(serializeCanvas(next)))
}
export function canvasFromTemplate(recipe:CanvasTemplate){
 return applyCanvasTemplate({...blankCanvas(),title:recipe.name},recipe)
}

/** Local authored text and explicit local reference metadata only. No media bytes,
 * source URLs, provider tokens, microphone, or remote services are accessed. */
export type WebReferenceAsset={id:string;label:string;kind:'image'|'video'|'text'}
export type WebLocalReference={index:number;assetId:string;label:string;kind:WebReferenceAsset['kind']}
export const referenceLimit=12
const safeId=(v:unknown):v is string=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=180&&!/[\u0000-\u001f\u007f]/.test(v)
const label=(v:unknown)=>typeof v==='string'?v.trim().slice(0,120):''
export function projectReferenceAssets(input:readonly WebReferenceAsset[]=[]):WebReferenceAsset[]{
 const counts=new Map<string,number>()
 for(const a of input)if(a&&safeId(a.id))counts.set(a.id,(counts.get(a.id)||0)+1)
 return input.flatMap(a=>a&&safeId(a.id)&&counts.get(a.id)===1&&['image','video','text'].includes(a.kind)&&label(a.label)?[{id:a.id,label:label(a.label),kind:a.kind}]:[]).slice(0,250)
}
export const referenceMarker=(i:number)=>'@素材'+i
export function referenceNumbers(prompt:string):number[]{
 return [...new Set([...prompt.matchAll(/@素材([1-9]\d{0,2})(?!\d)/g)].map(m=>Number(m[1])))]
}
export function addLocalReference(current:WebLocalReference[],asset:WebReferenceAsset,prompt:string){
 const existing=current.find(r=>r.assetId===asset.id&&r.kind===asset.kind)
 if(existing)return {references:current,reference:existing}
 if(current.length>=referenceLimit)throw Error('最多绑定 12 个本机参考素材，请先清理。')
 const index=Math.max(0,...current.map(r=>r.index),...referenceNumbers(prompt))+1
 if(index>999)throw Error('引用编号超限，请新建草稿。')
 const reference={index,assetId:asset.id,label:asset.label,kind:asset.kind}
 return {references:[...current,reference],reference}
}
export function insertLocalMarker(prompt:string,index:number,position:number){
 if(!Number.isInteger(index)||index<1||index>999)throw Error('引用编号无效')
 const at=Math.max(0,Math.min(prompt.length,Number.isFinite(position)?Math.floor(position):prompt.length)),before=prompt.slice(0,at),after=prompt.slice(at)
 const inserted=(before&&!/\s$/.test(before)?' ':'')+referenceMarker(index)+(after&&!/^\s/.test(after)?' ':'')
 const text=before+inserted+after
 if(text.length>16000)throw Error('增加引用后超过提示词上限，原稿未改变。')
 return {text,cursor:before.length+inserted.length}
}
export function removeLocalMarker(prompt:string,index:number){return prompt.replace(new RegExp('@素材'+index+'(?!\\d)','g'),'')}
export function selectedLocalReferences(prompt:string,references:readonly WebLocalReference[],assets:readonly WebReferenceAsset[]):WebLocalReference[]{
 const invalid=[...prompt.matchAll(/@素材(\d+)/g)].some(m=>!/^[1-9]\d{0,2}$/.test(m[1]))
 if(invalid)throw Error('存在无效素材编号，请删除该标记或重新插入。')
 const numbers=referenceNumbers(prompt),available=projectReferenceAssets(assets)
 if(numbers.length>referenceLimit)throw Error('提示词引用数量超过上限')
 return numbers.map(i=>{
  const snapshot=references.find(r=>r.index===i)
  const asset=snapshot&&available.find(a=>a.id===snapshot.assetId&&a.kind===snapshot.kind)
  if(!snapshot||!asset)throw Error('引用 '+referenceMarker(i)+' 未绑定本机可用素材，请删除此编号或重新插入。')
  return {index:i,assetId:asset.id,label:asset.label,kind:asset.kind}
 })
}
const templates={
 visual:{label:'视觉构图整理',fields:['主体与关键特征','画面布局和背景','光线、色彩与质感','需保持和避免的内容']},
 video:{label:'镜头提示词整理',fields:['主体与场景','镜头动作与景别','连续性和时间节奏','表现边界与需要避免的内容']},
 writing:{label:'文字结构整理',fields:['受众和目标','须保留的事实与资料','结构与表达方式','需要确认的信息']}
} as const
export type PromptTemplate=keyof typeof templates
export const localPromptTemplates=templates
export function buildLocalPromptTemplate(original:string,type:PromptTemplate):string{
 if(!Object.prototype.hasOwnProperty.call(templates,type))throw Error('未知的本地整理模板')
 // Intentionally preserve original text, add only editable headings. Neither
 // invented content nor implied AI rewriting is returned.
 const out=['【原始描述（保留可编辑）】',original,'','【可选补充项，按需要填写或删除】',...templates[type].fields.map(s=>s+'：')].join('\n')
 if(out.length>16000)throw Error('整理后超过 16000 字，请精简原稿；没有截断任何内容。')
 return out
}

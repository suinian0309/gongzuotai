import {allowedGraphicImage} from './graphicDocument'
export type Character={id:string;name:string;description:string;portrait:string}
export type Panel={id:string;image:string;scene:string;speech:string;character:string}
export type BookPage={id:string;caption:string;panels:Panel[]}
export type Book={title:string;author:string;characters:Character[];pages:BookPage[];comic:boolean}
const uid=():string=>globalThis.crypto?.randomUUID?.()??('book-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2))
export const panel=(id=uid()):Panel=>({id,image:'',scene:'',speech:'',character:''})
export const blankPage=(id=uid(),panelId=uid()):BookPage=>({id,caption:'',panels:[panel(panelId)]})
const safeSlotId=(v:unknown):v is string=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(v)
function slotId(raw:unknown,fallback:string,used:Set<string>,reserved:Set<string>){
  if(safeSlotId(raw)&&!used.has(raw)){used.add(raw);return raw}
  let id=fallback,i=0
  while(used.has(id)||reserved.has(id))id=fallback+'-'+(++i)
  used.add(id);return id
}
const record=(v:unknown):Record<string,unknown>=>v&&typeof v==='object'?v as Record<string,unknown>:{}
const list=(v:unknown,n:number)=>Array.isArray(v)?v.slice(0,n).map(record):[]
const txt=(v:unknown,n=1200)=>typeof v==='string'?v.slice(0,n):''
const image=(v:unknown)=>allowedGraphicImage(v)?v:''
export function readBook(raw:unknown,comic:boolean):Book{
 const data=record(raw)
 const characters:Character[]=[]
 for(const c of list(data.characters,12)){
   const id=txt(c.id,80)
   if(id&&!characters.some(v=>v.id===id))characters.push({id,name:txt(c.name,40),description:txt(c.description,600),portrait:image(c.portrait)})
 }
 const rawPages=list(data.pages,32)
 // Reserve existing IDs first, so a repaired legacy slot cannot steal an ID
 // from a later valid slot. IDs are stable across normalization and persisted on edits.
 const reserved=new Set<string>(),used=new Set<string>()
 for(const p of rawPages){
   if(safeSlotId(p.id))reserved.add(p.id)
   for(const f of list(p.panels,comic?4:1))if(safeSlotId(f.id))reserved.add(f.id)
 }
 const pages=rawPages.map((p,pi)=>{
   const id=slotId(p.id,'legacy-page-'+pi,used,reserved)
   const panels=list(p.panels,comic?4:1).map((f,fi)=>({
     id:slotId(f.id,'legacy-panel-'+pi+'-'+fi,used,reserved),
     character:characters.find(c=>c.id===f.character)?.id||'',scene:txt(f.scene),speech:txt(f.speech,300),image:image(f.image)
   }))
   return {id,caption:txt(p.caption,2000),panels:panels.length?panels:[panel(slotId(undefined,'legacy-panel-'+pi+'-0',used,reserved))]}
 })
 return {title:txt(data.title,100),author:txt(data.author,60),comic,characters,pages:pages.length?pages:[blankPage('legacy-page-0','legacy-panel-0-0')]}
}
export function move<T>(items:T[],from:number,delta:number){
 const next=items.slice(),to=from+delta
 if(from>=0&&from<items.length&&to>=0&&to<items.length)next.splice(to,0,...next.splice(from,1))
 return next
}
export function scenePrompt(book:Book,frame:Panel){
 const c=book.characters.find(v=>v.id===frame.character)
 return [book.comic?'漫画分格':'童书插画',book.title,c&&[c.name,c.description].filter(Boolean).join('，'),frame.scene].filter(Boolean).join(' · ')
}
const escape=(v:string)=>v.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
export function exportBook(book:Book){
 const b=readBook(book,book.comic)
 const pages=b.pages.map((p,i)=>'<section><small>'+String(i+1).padStart(2,'0')+' / '+b.pages.length+'</small><main class="n'+p.panels.length+'">'+p.panels.map(f=>{
 const c=b.characters.find(v=>v.id===f.character)
 return '<figure>'+(f.image?'<img alt="'+escape(f.scene)+'" src="'+f.image+'">':'<p>'+escape(f.scene)+'</p>')+(f.speech?'<figcaption>'+(c?'<b>'+escape(c.name)+'　</b>':'')+escape(f.speech)+'</figcaption>':'')+'</figure>'
 }).join('')+'</main><p>'+escape(p.caption)+'</p></section>').join('')
 return '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>'+escape(b.title)+'</title><style>body{color:#1d2535;background:#f5f6fa;font:18px/1.8 system-ui;margin:auto;padding:4%;max-width:850px}section{background:white;padding:4%;margin:24px 0;break-inside:avoid}main{display:grid;grid-template-columns:1fr 1fr;gap:12px}.n1,.n2{grid-template-columns:1fr}.n3 figure:first-child{grid-column:span 2}figure{margin:0;min-width:0;border:'+(b.comic?'2px solid':'none')+';background:#f7f8fb}img{display:block;width:100%;max-height:60vh;object-fit:contain}figcaption,p{padding:10px;white-space:pre-wrap;overflow-wrap:anywhere}small{color:#596682}@media print{section{break-before:page}}@media(max-width:500px){main{display:block}figure{margin-bottom:10px}}</style><h1>'+escape(b.title)+'</h1><p>'+escape(b.author)+'</p>'+pages+'</html>'
}

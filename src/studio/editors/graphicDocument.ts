/**
 * Local-first P1 page document. Pattern informed by the original MIT
 * graphicStudio/GraphicStudioPage.tsx (paipiange contributors, 2026);
 * the actual local rendering, document format and export are independent.
 */
export const graphicLayouts = ['cover','feature','quote','end'] as const
export type GraphicLayout = typeof graphicLayouts[number]
export type GraphicPage = {
  id:string; layout:GraphicLayout; title:string; subtitle:string; body:string;
  background:string; foreground:string; accent:string; image:string; imagePosition:string
}
export type GraphicDocument = Record<string,unknown> & {
  version:1; kind:'graphic'; pages:GraphicPage[]; title:string; ratio:'4:5'|'3:4'|'1:1';
}
export const graphicPageLimit = 20
const area=(v:unknown,max:number,fallback='')=>typeof v==='string'?v.slice(0,max):fallback
const color=(v:unknown,fb:string)=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v)?v:fb
export const allowedGraphicImage=(v:unknown):v is string=>typeof v==='string'&&v.length<1_400_000&&/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v)
const uid=()=>typeof crypto!=='undefined'&&typeof crypto.randomUUID==='function'?crypto.randomUUID():Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)
export const makeGraphicPage=(layout:GraphicLayout='feature'):GraphicPage=>({
  id:uid(),layout,title:layout==='cover'?'你的故事，从这里开始':layout==='end'?'谢谢观看':layout==='quote'?'一句话有力量':'输入本页标题',
  subtitle:layout==='cover'?'系列图文 · 自定义副标题':'',body:layout==='cover'?'在这里写下系列的主题、缘起与亮点。':'在这里写下本页内容，支持多行文字。',
  background:'#f5efe7',foreground:'#272520',accent:'#b85448',image:'',imagePosition:'center'
})
export function normalizeGraphicDocument(v:Record<string,unknown>|undefined):GraphicDocument{
  const existing=Array.isArray(v?.pages)?v.pages:[]
  const ids=new Set<string>(),reserved=new Set(existing.slice(0,graphicPageLimit).flatMap(item=>item&&typeof item==='object'&&typeof (item as Record<string,unknown>).id==='string'?[(item as Record<string,unknown>).id as string]:[]))
  const pages:GraphicPage[]=existing.slice(0,graphicPageLimit).flatMap((item,index)=>{
    if(!item||typeof item!=='object')return []
    const x=item as Record<string,unknown>
    let id=area(x.id,100)
    if(!/^[a-zA-Z0-9_-]{1,100}$/.test(id)||ids.has(id)){
      const base='legacy-graphic-page-'+index;id=base;let n=0
      while(ids.has(id)||reserved.has(id))id=base+'-'+(++n)
    }
    ids.add(id)
    const layout=graphicLayouts.includes(x.layout as GraphicLayout)?x.layout as GraphicLayout:'feature'
    return [{
      id,layout,title:area(x.title,100),subtitle:area(x.subtitle,180),body:area(x.body,1500),
      background:color(x.background,'#f5efe7'),foreground:color(x.foreground,'#272520'),accent:color(x.accent,'#b85448'),
      image:allowedGraphicImage(x.image)?x.image:'',imagePosition:['center','top','bottom','left','right'].includes(String(x.imagePosition))?String(x.imagePosition):'center'
    }]
  })
  const ratio=v?.ratio==='3:4'||v?.ratio==='1:1'?v.ratio:'4:5'
  return {version:1,kind:'graphic',title:area(v?.title,100,'图文系列'),ratio,pages:pages.length?pages:[{...makeGraphicPage('cover'),id:'legacy-graphic-page-0'}]}
}
export function reorderGraphicPages(pages:GraphicPage[],id:string,direction:-1|1):GraphicPage[]{
  const i=pages.findIndex(p=>p.id===id), j=i+direction
  if(i<0||j<0||j>=pages.length)return pages
  const out=[...pages];[out[i],out[j]]=[out[j]!,out[i]!];return out
}
export function duplicateGraphicPage(pages:GraphicPage[],id:string):GraphicPage[]{
  const index=pages.findIndex(p=>p.id===id)
  if(index<0||pages.length>=graphicPageLimit)return pages
  const out=[...pages];out.splice(index+1,0,{...pages[index]!,id:uid()});return out
}
export const escapeGraphicHtml=(v:string)=>v.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!))
export const graphicRatio=(r:GraphicDocument['ratio'])=>r.replace(':',' / ')
export function graphicPageMarkup(page:GraphicPage,index:number,total:number):string{
  const p=page,e=escapeGraphicHtml
  const image=allowedGraphicImage(p.image)?'<img class="kg-art" src="'+p.image+'" alt="" style="object-position:'+e(p.imagePosition)+'" />':'<div class="kg-empty"><span>•</span><span>✳</span><span>•</span></div>'
  return '<article class="kg-page kg-'+p.layout+'" style="--kg-bg:'+p.background+';--kg-fg:'+p.foreground+';--kg-accent:'+p.accent+'">'+
    '<header><span class="kg-kicker">SERIES / '+String(index+1).padStart(2,'0')+'</span><span>✳</span></header>'+
    '<div class="kg-copy"><h1>'+e(p.title)+'</h1>'+ (p.subtitle?'<h2>'+e(p.subtitle)+'</h2>':'')+(p.body?'<p>'+e(p.body)+'</p>':'')+'</div>'+
    '<div class="kg-art-frame">'+image+'</div>'+
    '<footer><span>KEJICODE STUDIO</span><span>'+String(index+1).padStart(2,'0')+' / '+String(total).padStart(2,'0')+'</span></footer></article>'
}
export const graphicRenderCss = '.kg-page{box-sizing:border-box;border-radius:1.3%;background:var(--kg-bg);color:var(--kg-fg);width:100%;display:flex;flex-direction:column;gap:3%;padding:7%;overflow:hidden;container-type:inline-size;aspect-ratio:var(--kg-ratio,4/5);font-family:system-ui,"Microsoft YaHei","PingFang SC",sans-serif;line-height:1.45;text-align:left;} .kg-page *{box-sizing:border-box;} .kg-page header,.kg-page footer{display:flex;justify-content:space-between;align-items:center;color:var(--kg-accent);font-weight:700;font-size:3.2cqi;flex-shrink:0;letter-spacing:.06em;} .kg-page header{border-bottom:1px solid currentColor;padding-bottom:2%;}.kg-page footer{margin-top:auto;border-top:1px solid currentColor;padding-top:2%;}.kg-copy{min-height:0;overflow:auto;flex:0 1 auto;overflow-wrap:anywhere;}.kg-copy h1{font-size:8.9cqi;line-height:1.16;margin:5% 0 5%;font-weight:850;white-space:pre-wrap;color:inherit;}.kg-copy h2{font-size:5.5cqi;color:var(--kg-accent);margin:0 0 4%;font-weight:650;white-space:pre-wrap;}.kg-copy p{font-size:4.8cqi;margin:0;white-space:pre-wrap;color:inherit;}.kg-art-frame{min-height:15%;flex:1;overflow:hidden;border-radius:2%;display:flex;position:relative}.kg-art{width:100%;height:100%;position:absolute;object-fit:cover}.kg-empty{width:100%;height:100%;min-height:60px;display:flex;gap:10%;align-items:center;justify-content:center;background:color-mix(in srgb,var(--kg-accent) 14%,var(--kg-bg));color:var(--kg-accent);font-size:14cqi;}.kg-feature .kg-art-frame{order:1}.kg-feature .kg-copy{order:2}.kg-feature footer{order:3}.kg-cover .kg-copy{flex-grow:0}.kg-quote .kg-art-frame{flex:0 1 24%;}.kg-quote .kg-copy{margin:auto 0;}.kg-quote .kg-copy h1:before{content:"“";display:block;color:var(--kg-accent);font-size:14cqi;line-height:.6;margin-top:6%;}.kg-end .kg-copy{text-align:center;margin:auto 0;}.kg-end .kg-art-frame{flex:0 1 27%;}@media print{.kg-page{border-radius:0;box-shadow:none;break-after:page;}}'
export function exportGraphicHtml(input:GraphicDocument):string{
  const data=normalizeGraphicDocument(input),title=escapeGraphicHtml(data.title)
  return '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+title+'</title><style>body{margin:0;background:#e4e6e8;color:#222;font-family:system-ui,sans-serif}main{display:grid;gap:28px;max-width:620px;margin:24px auto;padding:0 14px}h1.series{font-size:22px;text-align:center;margin:0}.kg-page{--kg-ratio:'+graphicRatio(data.ratio)+';box-shadow:0 8px 28px #0002}'+graphicRenderCss+'@media print{body{background:white}main{display:block;margin:0;padding:0}h1.series{display:none}.kg-page{width:100%;margin:0;break-after:page;}@page{margin:0}}</style></head><body><main><h1 class="series">'+title+'</h1>'+data.pages.map((p,i)=>graphicPageMarkup(p,i,data.pages.length)).join('')+'</main></body></html>'
}
export function graphicFilename(title:string,extension:string):string{
  return (title.replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').trim().slice(0,70)||'graphic')+'.'+extension
}

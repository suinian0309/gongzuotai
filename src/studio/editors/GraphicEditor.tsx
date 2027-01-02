import {downloadEditorFile} from './downloadEditorFile'
import {useEffect,useLayoutEffect,useRef,useState,type CSSProperties} from 'react'
import {
  type GraphicDocument,type GraphicPage,type GraphicLayout, normalizeGraphicDocument,makeGraphicPage,
  graphicPageLimit,duplicateGraphicPage,reorderGraphicPages,graphicLayouts,graphicRenderCss,
  graphicPageMarkup,graphicRatio,exportGraphicHtml,graphicFilename,allowedGraphicImage
} from './graphicDocument'
import './graphicEditor.css'
import {GraphicDeliveryPanel} from './GraphicDeliveryPanel'
import {inspectRasterBytes} from './graphicRaster'
import {graphicEditorTargets,type EditorTarget} from '../editorTargets'

type Props={projectId:string; document:Record<string,unknown>|undefined; onSave:(document:Record<string,unknown>)=>void;onBatch?:(targets:EditorTarget[])=>void;onPickMaterial?:(target:EditorTarget)=>void}
const layouts:Record<GraphicLayout,string>={cover:'封面',feature:'图文',quote:'引语',end:'结尾'}
const themes=[{label:'奶油暖棕',bg:'#f5efe7',fg:'#272520',ac:'#b85448'},{label:'蓝调科技',bg:'#e9f1fa',fg:'#132a41',ac:'#3972b9'},{label:'极简墨绿',bg:'#ecf0e8',fg:'#223d34',ac:'#3b7f69'},{label:'夜色金',bg:'#1e2431',fg:'#f8f3e6',ac:'#d9af6b'},{label:'粉紫',bg:'#f8edf7',fg:'#33283e',ac:'#aa5088'}]
function download(filename:string,data:string,mime:string){return downloadEditorFile(new Blob([data],{type:mime}),filename).catch(error=>window.alert(error instanceof Error?error.message:String(error)))}
/** Only user-selected local raster images, downsampled; no network access, metadata discarded. */
export async function readGraphicImage(file:File):Promise<string>{
  if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>20*1024*1024)throw new Error('请选择 20 MB 以内的 PNG、JPEG 或 WebP 图片。')
  const pixels=inspectRasterBytes(new Uint8Array(await file.arrayBuffer()),file.type,24_000_000)
  const url=URL.createObjectURL(file)
  try {
    const image=new Image();image.src=url;await image.decode()
    if(!image.naturalWidth||!image.naturalHeight||image.naturalWidth*image.naturalHeight>24_000_000||image.naturalWidth*image.naturalHeight!==pixels.width*pixels.height)throw new Error('图像尺寸过大，无法安全处理。')
    const scale=Math.min(1,1280/Math.max(image.naturalWidth,image.naturalHeight))
    const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale))
    const ctx=canvas.getContext('2d');if(!ctx)throw new Error('此设备无法使用画布。')
    ctx.drawImage(image,0,0,canvas.width,canvas.height)
    let data=canvas.toDataURL('image/webp',.8)
    if(!allowedGraphicImage(data)){ctx.globalCompositeOperation='destination-over';ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);data=canvas.toDataURL('image/jpeg',.68)}
    if(!allowedGraphicImage(data))throw new Error('图像转换失败，请选择较小的图片。')
    return data
  }finally{URL.revokeObjectURL(url)}
}
function InnerGraphicEditor({projectId,document:initial,onSave,onBatch,onPickMaterial}:Props){
  const [value,setValue]=useState(()=>normalizeGraphicDocument(initial))
  const [selected,setSelected]=useState(()=>value.pages[0]!.id)
  const [message,setMessage]=useState('')
  const [addLayout,setAddLayout]=useState<GraphicLayout>('feature')
  const [busy,setBusy]=useState(false)
  const latest=useRef(value), active=useRef(true)
  useEffect(()=>{active.current=true;return()=>{active.current=false}},[])
  useLayoutEffect(()=>{
    if(!initial)return
    const next=normalizeGraphicDocument(initial)
    if(JSON.stringify(next)!==JSON.stringify(latest.current)){latest.current=next;setValue(next);if(!next.pages.some(p=>p.id===selected))setSelected(next.pages[0]!.id)}
  },[initial])
  const page=value.pages.find(p=>p.id===selected)||value.pages[0]!
  const index=value.pages.findIndex(p=>p.id===page.id)
  const batchCount=value.pages.filter(p=>!p.image&&[p.title,p.subtitle,p.body].some(x=>x.trim())).length
  const currentTarget=()=>graphicEditorTargets(latest.current,true).find(t=>t.slotId===page.id)
  function emit(targets:EditorTarget[]){onSave(latest.current);onBatch?.(targets)}
  const commit=(edit:(old:GraphicDocument)=>GraphicDocument)=>{
    const next=edit(latest.current);latest.current=next;setValue(next);onSave(next)
  }
  const update=(patch:Partial<GraphicPage>,id=page.id)=>commit(old=>({...old,pages:old.pages.map(p=>p.id===id?{...p,...patch}:p)}))
  const add=()=>{if(latest.current.pages.length>=graphicPageLimit)return;const next=makeGraphicPage(addLayout);commit(old=>({...old,pages:[...old.pages,next]}));setSelected(next.id)}
  const copy=()=>{if(latest.current.pages.length>=graphicPageLimit)return;const next=duplicateGraphicPage(latest.current.pages,page.id);commit(old=>({...old,pages:next}));setSelected(next[index+1]!.id)}
  const remove=()=>{if(value.pages.length<2||!window.confirm('删除当前页面？'))return;const next=latest.current.pages.filter(p=>p.id!==page.id);commit(old=>({...old,pages:next}));setSelected(next[Math.min(index,next.length-1)]!.id)}
  const pickImage=async(file:File|undefined)=>{
    if(!file||busy)return
    const id=page.id;setBusy(true);setMessage('正在转换本地图像...')
    try{const image=await readGraphicImage(file);if(active.current){update({image},id);setMessage('本地图像已保存。')}}
    catch(error){if(active.current)setMessage(error instanceof Error?error.message:'读取失败')}
    finally{if(active.current)setBusy(false)}
  }
  const restore=async(file:File|undefined)=>{
    if(!file||busy)return
    if(file.size>30*1024*1024){setMessage('项目文件太大。');return}
    try{
      const parsed:unknown=JSON.parse(await file.text())
      if(!parsed||typeof parsed!=='object'||(parsed as Record<string,unknown>).kind!=='graphic'||(parsed as Record<string,unknown>).version!==1||!Array.isArray((parsed as Record<string,unknown>).pages))throw new Error('该文件不是支持的图文项目。')
      const raw=parsed as Record<string,unknown>,pages=raw.pages as unknown[]
      if(pages.length<1||pages.length>graphicPageLimit)throw Error('导入页数不在 1–20 页范围，未替换原项目。请先拆分文件。')
      if(typeof raw.title==='string'&&raw.title.length>100)throw Error('系列名称超出编辑器限制，请先调整原备份。')
      const missing:number[]=[]
      for(let i=0;i<pages.length;i++){
        const p=pages[i] as Record<string,unknown>|null
        if(!p||typeof p!=='object')throw Error('第 '+(i+1)+' 页格式无效，未导入。')
        for(const [key,max] of [['title',100],['subtitle',180],['body',1500]] as const){
          if(typeof p[key]==='string'&&(p[key] as string).length>max)throw Error('第 '+(i+1)+' 页文字过长，请在原文件中分拆或调整，未截断、未导入。')
        }
        if(p.image&&!allowedGraphicImage(p.image))missing.push(i+1)
      }
      const warning=missing.length?'第 '+missing.join('、')+' 页的配图不是可直接保留的本地图片，导入会留下空占位（不会访问链接）。':''
      if(!active.current||!window.confirm(warning+'导入将替换当前项目页面，确定继续？'))return
      const next=normalizeGraphicDocument(parsed as Record<string,unknown>);commit(()=>next);setSelected(next.pages[0]!.id);setMessage('已导入图文备份并保存。')
    }catch(error){if(active.current)setMessage(error instanceof Error?error.message:'导入失败')}
  }
  return <section className="ks-graphic-editor" aria-label="多页图文编辑器" data-project-id={projectId}>
    <style>{graphicRenderCss}</style>
    <div className="kg-heading">
      <div><span className="kg-eyebrow">CREATIVE STUDIO / 02</span><h3>多页图文排版编辑器</h3><p>在本地逐页编排，修改即保存，不需要模型或网络。</p></div>
      <div className="kg-export-actions">
        <button type="button" onClick={()=>{download(graphicFilename(value.title,'html'),exportGraphicHtml(value),'text/html;charset=utf-8');setMessage('已发起 HTML 文件下载。')}} className="kg-primary">导出全部 HTML</button>
        <button type="button" onClick={()=>download(graphicFilename(value.title,'graphic.json'),JSON.stringify(value,null,2),'application/json;charset=utf-8')}>导出项目 JSON</button>
        {onBatch&&<button type="button" disabled={!batchCount} onClick={()=>emit(graphicEditorTargets(latest.current).filter(t=>!t.hasImage))}>批量生成待补配图 · {batchCount}</button>}
        <label className="kg-file">导入项目<input type="file" accept=".json,application/json" aria-label="导入图文项目" disabled={busy} onChange={e=>{void restore(e.target.files?.[0]);e.currentTarget.value=''}}/></label>
      </div>
    </div>
    <div className="kg-overview"><label>图文系列名称<input value={value.title} aria-label="图文系列名称" maxLength={100} onChange={e=>commit(old=>({...old,title:e.target.value}))}/></label>
      <label>页面比例<select aria-label="页面比例" value={value.ratio} onChange={e=>commit(old=>({...old,ratio:e.target.value as GraphicDocument['ratio']}))}><option>4:5</option><option>3:4</option><option>1:1</option></select></label>
      <span className="kg-saved">● {value.pages.length} 页 · 本地文档</span>
    </div>
    <div className="kg-editor-grid">
      <aside className="kg-pages"><div className="kg-subheading">页面 <span>{value.pages.length}/{graphicPageLimit}</span></div>
        <div className="kg-page-add"><select aria-label="新页面版式" value={addLayout} onChange={e=>setAddLayout(e.target.value as GraphicLayout)}>{graphicLayouts.map(l=><option value={l} key={l}>{layouts[l]}</option>)}</select><button type="button" onClick={add} disabled={value.pages.length>=graphicPageLimit}>＋ 新增</button></div>
        <ol>{value.pages.map((p,i)=><li key={p.id}><button type="button" onClick={()=>setSelected(p.id)} className={p.id===page.id?'kg-selected':''} aria-pressed={p.id===page.id} aria-label={'选择第'+(i+1)+'页'}>
          <span className="kg-page-thumb" style={{background:p.background,color:p.foreground,borderLeft:'5px solid '+p.accent}}><span>{String(i+1).padStart(2,'0')}</span></span>
          <span><strong>{layouts[p.layout]}</strong><small>{p.title||'未填写标题'}</small></span></button></li>)}</ol>
        <div className="kg-page-ops"><button type="button" aria-label="上移当前页" disabled={index===0} onClick={()=>commit(old=>({...old,pages:reorderGraphicPages(old.pages,page.id,-1)}))}>↑</button><button type="button" aria-label="下移当前页" disabled={index===value.pages.length-1} onClick={()=>commit(old=>({...old,pages:reorderGraphicPages(old.pages,page.id,1)}))}>↓</button><button type="button" disabled={value.pages.length>=graphicPageLimit} onClick={copy}>复制</button><button type="button" disabled={value.pages.length<=1} onClick={remove}>删除</button></div>
      </aside>
      <div className="kg-canvas"><div className="kg-subheading">实时预览 <span>{String(index+1).padStart(2,'0')} / {String(value.pages.length).padStart(2,'0')}</span></div>
        <div className="kg-canvas-board"><div className="kg-canvas-art" style={{'--kg-ratio':graphicRatio(value.ratio)} as CSSProperties} dangerouslySetInnerHTML={{__html:graphicPageMarkup(page,index,value.pages.length)}}/></div>
        <p>导出的 HTML 使用相同排版。正文过长时可在画面内滚动浏览，建议分拆为新页。</p>
      </div>
      <aside className="kg-inspector"><div className="kg-subheading">当前页面内容 <span>{layouts[page.layout]}</span></div>
        <label>页面版式<select aria-label="页面版式" value={page.layout} onChange={e=>update({layout:e.target.value as GraphicLayout})}>{graphicLayouts.map(l=><option value={l} key={l}>{layouts[l]}</option>)}</select></label>
        <label>本页标题<input aria-label="本页标题" value={page.title} maxLength={100} onChange={e=>update({title:e.target.value})}/></label>
        <label>本页副标题<input aria-label="本页副标题" value={page.subtitle} maxLength={180} onChange={e=>update({subtitle:e.target.value})}/></label>
        <label>本页正文<textarea aria-label="本页正文" rows={5} value={page.body} maxLength={1500} onChange={e=>update({body:e.target.value})}/><small>{page.body.length}/1500</small></label>
        <div className="kg-subheading">主题配色</div>
        <div className="kg-themes">{themes.map(t=><button type="button" key={t.label} title={t.label} aria-label={t.label} style={{background:t.bg,color:t.fg,borderColor:t.ac}} onClick={()=>update({background:t.bg,foreground:t.fg,accent:t.ac})}>{t.label}</button>)}</div>
        <div className="kg-colors">{(['background','foreground','accent'] as const).map((key,i)=><label key={key}>{['背景','文字','强调'][i]}<input type="color" aria-label={['背景颜色','文字颜色','强调颜色'][i]} value={page[key]} onChange={e=>update({[key]:e.target.value})}/></label>)}</div>
        <label className="kg-file kg-image-file">＋ {page.image?'替换本地配图':'选择本地配图'}<input type="file" aria-label="选择本地配图" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={e=>{void pickImage(e.target.files?.[0]);e.currentTarget.value=''}}/></label>
        {onPickMaterial&&<button type="button" onClick={()=>{const target=currentTarget();if(target){onSave(latest.current);onPickMaterial(target)}}}>从素材库选图</button>}
        {onBatch&&<button type="button" onClick={()=>{const target=currentTarget();if(target)emit([target])}}>当前页加入生成队列</button>}
        {page.image&&<div className="kg-image-ops"><label>裁切重点<select value={page.imagePosition} aria-label="裁切重点" onChange={e=>update({imagePosition:e.target.value})}><option value="center">居中</option><option value="top">顶部</option><option value="bottom">底部</option><option value="left">左侧</option><option value="right">右侧</option></select></label><button type="button" onClick={()=>update({image:''})}>移除配图</button></div>}
      </aside>
    </div>
    <GraphicDeliveryPanel source={value} pageIndex={index} disabled={busy}/>
    {message&&<p role="status" className="kg-message">{message}</p>}
  </section>
}
export default function GraphicEditor(props:Props){return <InnerGraphicEditor key={props.projectId} {...props}/>}

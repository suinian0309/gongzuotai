import {useEffect,useRef,useState} from 'react'
import {downloadEditorFile} from './downloadEditorFile'
import {graphicFilename,type GraphicDocument} from './graphicDocument'
import {maxGraphicZip,rasterSize,renderGraphicRaster,type GraphicRasterWidth} from './graphicRaster'
import {graphicRasterName,graphicZipSize,makeGraphicZip} from './graphicZip'

type PagePng={index:number;width:number;height:number;missing:boolean;blob:Blob}
type Preview={source:GraphicDocument;width:GraphicRasterWidth;allow:boolean;all:boolean;pages:PagePng[]}
const mib=(n:number)=>(n/1024/1024).toFixed(2)+' MiB'
export function GraphicDeliveryPanel({source,pageIndex,disabled}:{source:GraphicDocument;pageIndex:number;disabled?:boolean}){
 const [width,setWidth]=useState<GraphicRasterWidth>(1080),[allow,setAllow]=useState(false),[preview,setPreview]=useState<Preview>(),[selected,setSelected]=useState(0),[display,setDisplay]=useState<{blob:Blob;url:string}>(),[loadedUrl,setLoadedUrl]=useState(''),[busy,setBusy]=useState(false),[note,setNote]=useState('')
 const serial=useRef(0),alive=useRef(true),inFlight=useRef(false)
 const latest=useRef({source,pageIndex,width,allow});latest.current={source,pageIndex,width,allow}
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;serial.current++}},[])
 useEffect(()=>{serial.current++;setPreview(undefined);setNote('')},[source,pageIndex,width,allow])
 const current=preview&&preview.source===source&&preview.width===width&&preview.allow===allow?preview:undefined
 const page=current?.pages[selected]
 const url=page&&display?.blob===page.blob?display.url:''
 useEffect(()=>{
   setLoadedUrl('');if(!page){setDisplay(undefined);return}
   const link=URL.createObjectURL(page.blob);setDisplay({blob:page.blob,url:link});return()=>URL.revokeObjectURL(link)
 },[page])
 const matches=(id:number,snapshot:{source:GraphicDocument;pageIndex:number;width:GraphicRasterWidth;allow:boolean})=>alive.current&&id===serial.current&&latest.current.source===snapshot.source&&latest.current.pageIndex===snapshot.pageIndex&&latest.current.width===snapshot.width&&latest.current.allow===snapshot.allow
 async function prepare(all:boolean){
   if(disabled||inFlight.current)return
   const id=++serial.current,snapshot={source,pageIndex,width,allow}
   const indices=all?source.pages.map((_,i)=>i):[pageIndex]
   inFlight.current=true;setBusy(true);setPreview(undefined);setNote('')
   try{
    const images:PagePng[]=[]
    for(const index of indices){
      if(!matches(id,snapshot))return
      setNote('正在检查及渲染第 '+(index+1)+' 页…')
      try{
        const result=await renderGraphicRaster(source.pages[index]!,index,source.pages.length,source.ratio,width,allow)
        if(!matches(id,snapshot))return
        images.push({index,...result})
        if(all)graphicZipSize(images)
      }catch(e){throw Error('第 '+(index+1)+' 页：'+(e instanceof Error?e.message:'无法生成 PNG'))}
    }
    if(matches(id,snapshot)){setPreview({source,width,allow,all,pages:images});setSelected(0);setNote('预览已就绪。未写文件；请检查画面后主动导出。')}
   }catch(e){if(matches(id,snapshot))setNote(e instanceof Error?e.message:'预览生成失败')}
   finally{inFlight.current=false;if(alive.current)setBusy(false)}
 }
 async function download(zip:boolean){
   if(disabled||inFlight.current||!current||!page||!url||loadedUrl!==url||zip&&!current.all)return
   const file=zip?graphicFilename(source.title,'pages.zip'):graphicFilename(source.title+'-'+graphicRasterName(page.index).replace('.png',''),'png')
   if(!window.confirm(zip?'确认将预览的 '+current.pages.length+' 页保存为本地 ZIP？':'确认将当前已预览的页面保存为本地 PNG？'))return
   const id=++serial.current,snapshot={source,pageIndex,width,allow}
   inFlight.current=true;setBusy(true);setNote('')
   try{
     const blob=zip?await makeGraphicZip(current.pages,()=>matches(id,snapshot)):page.blob
     if(!matches(id,snapshot))return
     await downloadEditorFile(blob,file)
     if(matches(id,snapshot))setNote('已发起本地文件保存/下载，请到所选目录或浏览器下载记录核对实际文件。')
   }catch(e){if(matches(id,snapshot))setNote(e instanceof Error?e.message:'文件导出未完成')}
   finally{inFlight.current=false;if(alive.current)setBusy(false)}
 }
 const size=rasterSize(source.ratio,width),missing=source.pages.flatMap((p,i)=>p.image?[]:[i+1])
 return <section aria-label="图文高清交付" className="kg-delivery" style={{border:'1px solid #dce2e8',padding:12,borderRadius:12,marginTop:16,minWidth:0}}>
  <div className="kg-subheading"><b>高清 PNG / 整组 ZIP</b><span>离线渲染 · 不请求模型或网络</span></div>
  <p>高清文件使用本机 Canvas 和系统字体，文字及图片按画布尺寸重新排版，可能与 HTML 预览不同。请以这里的实际 PNG 预览为准；字体缺失或不同设备的 Emoji 字形可能不同。长文无法完整放入时将阻止导出，不会自动缩小或截掉文字。不会自动获取或刷新外部/过期的素材链接，请上传有权使用的本地图。</p>
  <label>导出尺寸<select aria-label="高清导出尺寸" value={width} disabled={busy||disabled} onChange={e=>setWidth(Number(e.target.value) as GraphicRasterWidth)}><option value={1080}>1080px 宽</option><option value={1440}>1440px 宽</option></select></label>
  <p>{size.width} × {size.height} px · 最多 20 页 · 每页 PNG ≤ 8 MiB · 整组 ZIP ≤ {Math.floor(maxGraphicZip/1024/1024)} MiB。大文件可逐页导出。</p>
  {!!missing.length&&<p role="status" style={{color:'#965516'}}>第 {missing.join('、')} 页缺少本地配图。默认拦截含缺图的导出，只有明确允许才绘制“本地配图占位”。</p>}
  <label style={{display:'flex',flexDirection:'row',alignItems:'center',gap:8}}><input type="checkbox" style={{width:'auto'}} checked={allow} disabled={busy||disabled} onChange={e=>setAllow(e.target.checked)}/> 我同意缺图页面使用本地占位</label>
  <div className="kg-export-actions" style={{marginTop:8}}>
    <button type="button" disabled={busy||disabled||(!allow&&!source.pages[pageIndex]?.image)} onClick={()=>void prepare(false)}>检查并预览当前页 PNG</button>
    <button type="button" disabled={busy||disabled||(!allow&&missing.length>0)} onClick={()=>void prepare(true)}>检查并预览整组 PNG</button></div>
  {current&&page&&url&&<div style={{display:'grid',gap:8,marginTop:10,minWidth:0}}>
   <div className="kg-export-actions">{current.pages.map((p,i)=><button type="button" key={p.index} disabled={busy||disabled} aria-pressed={i===selected} onClick={()=>setSelected(i)}>第 {p.index+1} 页{p.missing?'（占位）':''}</button>)}</div>
   <img src={url} onLoad={()=>setLoadedUrl(url)} onError={()=>{setLoadedUrl('');setNote('实际 PNG 预览无法显示，请重新检查，未导出文件。')}} alt={'第 '+(page.index+1)+' 页实际待导出的 PNG'} style={{maxWidth:'100%',maxHeight:680,objectFit:'contain',justifySelf:'center',border:'1px solid #dce2e8'}}/>
   <small>{page.width} × {page.height} · {mib(page.blob.size)} · 当前预览与下载 PNG 为同一文件。{current.all?' 已验证 '+current.pages.length+' 页，ZIP 约 '+mib(graphicZipSize(current.pages))+'。':''}</small>
   <div className="kg-export-actions"><button className="kg-primary" type="button" disabled={busy||disabled||loadedUrl!==url} onClick={()=>void download(false)}>下载已预览 PNG</button>{current.all&&<button type="button" disabled={busy||disabled} onClick={()=>void download(true)}>下载整组 ZIP</button>}</div>
  </div>}
  {note&&<p className="kg-message" role="status">{note}</p>}
 </section>
}

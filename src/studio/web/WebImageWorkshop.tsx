import {useEffect,useMemo,useRef,useState,type PointerEvent} from 'react'
import type {Work} from '../workspace'
import {archiveKind,workFile,workFileName} from './webWorkAssets'
import {downloadEditorFile} from '../editors/downloadEditorFile'
import {applyImageCrop,beginImageHistory,centerImageCrop,commitImageRevision,editFileName,fitImageSize,initialImageRevision,lockRatioSize,resizeImageRevision,rotateImageRevision,shiftImageHistory,validCrop,type ImageCrop,type ImageHistory,type ImageRevision} from './webImageEditModel'
import {editedImageWork,encodeImageRevision,loadLocalImage,paintImageRevision,type ImageOutputMime,type LocalImageOriginal} from './webImageEditRender'
import './webImageWorkshop.css'
type Props={works:readonly Work[];onSave:(w:Work)=>Promise<void>;onBind:(w:Work)=>string;onClose:()=>void}
type CropDraft={x:string;y:string;width:string;height:string}
const int=(s:string)=>/^\d+$/.test(s)?Number(s):NaN
const strCrop=(c:ImageCrop):CropDraft=>({x:String(c.x),y:String(c.y),width:String(c.width),height:String(c.height)})
const readCrop=(c:CropDraft):ImageCrop=>({x:int(c.x),y:int(c.y),width:int(c.width),height:int(c.height)})
const displayWidth=(w:number,h:number)=>Math.min(450,Math.max(1,350*w/h))
const presets=[['1:1',1,1],['4:5',4,5],['16:9',16,9],['9:16',9,16]] as const
export default function WebImageWorkshop({works,onSave,onBind,onClose}:Props){
 const dialog=useRef<HTMLDialogElement>(null),canvas=useRef<HTMLCanvasElement>(null),live=useRef(true),currentSource=useRef<LocalImageOriginal>(),operation=useRef<AbortController>()
 const [source,setSource]=useState<LocalImageOriginal>(),[history,setHistory]=useState<ImageHistory>(),[rights,setRights]=useState(false),[job,setJob]=useState<'read'|'export'|'save'>(),[message,say]=useState('')
 const [picked,setPicked]=useState(''),[crop,setCrop]=useState<CropDraft>({x:'0',y:'0',width:'',height:''}),[width,setWidth]=useState(''),[height,setHeight]=useState(''),[lock,setLock]=useState(true)
 const [draw,setDraw]=useState(false),[mime,setMime]=useState<ImageOutputMime>('image/png'),[quality,setQuality]=useState(90)
 const drag=useRef<{id:number;x:number;y:number}>(),edit=history?.entries[history.index],dirty=!!(source&&edit&&JSON.stringify(edit)!==JSON.stringify(initialImageRevision(source.size)))
 const choices=useMemo(()=>works.filter(w=>w.kind===1&&archiveKind(w)?.startsWith('image/')),[works])
 const draft=readCrop(crop),draftValid=!!source&&validCrop(draft,source.size)
 useEffect(()=>{live.current=true;const d=dialog.current;if(d&&!d.open){try{d.showModal()}catch{d.setAttribute('open','')}}
  return()=>{live.current=false;operation.current?.abort();currentSource.current?.close();currentSource.current=undefined}
 },[])
 useEffect(()=>{if(!edit)return;setCrop(strCrop(edit.crop));setWidth(String(edit.size.width));setHeight(String(edit.size.height))},[edit])
 useEffect(()=>{const c=canvas.current;if(!c||!source||!edit)return
  try{paintImageRevision(c,source,edit,fitImageSize(edit.size,768))}catch(e){say(e instanceof Error?e.message:'无法显示本机预览')}
  return()=>{c.width=1;c.height=1}
 },[source,edit])
 const commit=(next:ImageRevision)=>{setHistory(h=>h?commitImageRevision(h,next):h);say('已更新本机编辑参数；原图未改变。')}
 const attempt=(fn:()=>ImageRevision)=>{try{commit(fn())}catch(e){say(e instanceof Error?e.message:'无法更新本机参数')}}
 async function load(file:File|undefined){
  if(!file||!rights||job)return
  if(dirty&&!window.confirm('更换原图将丢弃当前未保存的编辑参数；已有原件和副本不变。继续？'))return
  setRights(false);setJob('read');say('正在核对本机图像格式和尺寸…')
  const ac=new AbortController();operation.current=ac
  try{const decoded=await loadLocalImage(file,ac.signal)
   if(!live.current||ac.signal.aborted){decoded.close();return}
   currentSource.current?.close();currentSource.current=decoded;setSource(decoded);setHistory(beginImageHistory(decoded.size));setDraw(false);setLock(true);say('原图已载入；修改仅作用于可撤销的编辑参数。')
  }catch(e){if(live.current)say(e instanceof Error?e.message:'无法读取此本地图像；已保留原编辑。')}
  finally{if(operation.current===ac)operation.current=undefined;if(live.current)setJob(undefined)}
 }
 function loadWork(){try{const w=choices.find(w=>w.id===picked);if(!w)throw Error('此作品不存在或不是本机图片。');void load(workFile(w,workFileName(w)))}catch(e){say(e instanceof Error?e.message:'无法读取本机作品')}}
 function close(){if(job)return;if(dirty&&!window.confirm('关闭将丢弃当前未保留的编辑参数；已下载或另存的副本不受影响。关闭？'))return;onClose()}
 function pointerPoint(e:PointerEvent<HTMLDivElement>){if(!source)return
  const bounds=e.currentTarget.getBoundingClientRect()
  return {x:Math.max(0,Math.min(source.size.width,Math.round((e.clientX-bounds.left)*source.size.width/Math.max(1,bounds.width)))),y:Math.max(0,Math.min(source.size.height,Math.round((e.clientY-bounds.top)*source.size.height/Math.max(1,bounds.height))))}
 }
 function down(e:PointerEvent<HTMLDivElement>){if(!draw||job||!e.isPrimary||e.button!==0)return;const at=pointerPoint(e);if(!at)return;e.preventDefault();drag.current={id:e.pointerId,...at};e.currentTarget.setPointerCapture(e.pointerId)}
 function move(e:PointerEvent<HTMLDivElement>){const start=drag.current,at=pointerPoint(e);if(!source||!start||start.id!==e.pointerId||!at)return
  const x=Math.min(source.size.width-1,Math.min(start.x,at.x)),y=Math.min(source.size.height-1,Math.min(start.y,at.y))
  const w=Math.max(1,Math.min(source.size.width-x,Math.abs(start.x-at.x))),h=Math.max(1,Math.min(source.size.height-y,Math.abs(start.y-at.y)))
  setCrop(strCrop({x,y,width:w,height:h}))
 }
 function updateSize(side:'width'|'height',value:string){if(side==='width')setWidth(value);else setHeight(value)
  if(lock&&edit&&Number.isFinite(int(value))&&int(value)>0){const size=lockRatioSize(edit,side,int(value));if(side==='width')setHeight(String(size.height));else setWidth(String(size.width))}
 }
 async function deliver(action:'download'|'save'|'bind'){
  if(!source||!edit||job)return
  const ac=new AbortController();operation.current=ac;setJob(action==='download'?'export':'save');say('正在本地编码 '+mime+'…')
  try{
   const blob=await encodeImageRevision(source,edit,mime,quality/100,ac.signal)
   const fileName=editFileName(source.file.name,edit.size,mime)
   if(action==='download'){await downloadEditorFile(blob,fileName);if(live.current)say('已导出 '+fileName+' · '+blob.size+' 字节。')}
   else{const work=await editedImageWork(blob,source.file.name,edit,ac.signal);if(ac.signal.aborted)return
    await onSave(work)
    if(!live.current)return
    if(action==='bind'){let note:string;try{note=onBind(work)}catch(e){note='已另存副本；绑定未完成：'+(e instanceof Error?e.message:'请从本机素材手动引用。')}say(note)}
    else say('已另存为本机新作品：'+work.prompt+'；没有覆盖原作品。')
   }
  }catch(e){if(live.current)say(e instanceof Error?e.message:'本机图像处理未完成。')}
  finally{if(operation.current===ac)operation.current=undefined;if(live.current)setJob(undefined)}
 }
 return <dialog ref={dialog} className="kc-image-workshop" aria-label="本地图像后期工坊" onCancel={e=>{e.preventDefault();close()}}>
  <header><div><small>IMAGE WORKSHOP / LOCAL</small><h2>图像后期工坊</h2><p>精确裁剪、旋转、翻转、调整像素及另存；全部在本机完成，不调用模型，不覆盖原件。</p></div><button type="button" disabled={!!job} onClick={close}>关闭图像后期</button></header>
  <fieldset disabled={!!job}><legend>1 · 选择有权使用的本机原图</legend><label className="kc-iw-consent"><input type="checkbox" checked={rights} onChange={e=>setRights(e.target.checked)}/>我有权处理所选原图，并仅在本机保存或引用；不授权上传到模型。</label>
   <div className="kc-iw-upload"><label>本机图片（≤16 MiB）<input aria-label="选择后期原图" type="file" disabled={!rights||!!job} accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp" onChange={e=>{void load(e.currentTarget.files?.[0]);e.currentTarget.value=''}}/></label>
    <label>已有本机图像作品<select aria-label="已有本机图像作品" value={picked} onChange={e=>setPicked(e.target.value)}><option value="">选择已归档的本机图像</option>{choices.map(w=><option key={w.id} value={w.id}>{w.prompt.slice(0,100)||'未命名本机图像'}</option>)}</select></label><button type="button" disabled={!rights||!picked} onClick={loadWork}>载入选中作品</button></div>
   <small>静态 PNG/JPEG/WebP，原图最大 24 MP、边长8192。外链与动画图不被读取，EXIF 等元数据不会写入编辑结果。</small></fieldset>
  {source&&edit&&history&&<>
   <div className="kc-iw-preview-grid">
    <section><h3>原图 / 裁剪框</h3><small>{source.file.name} · {source.size.width} × {source.size.height} px · {source.file.size} 字节</small><div className="kc-iw-source-surface"><div className={'kc-iw-source'+(draw?' is-drawing':'')} style={{width:displayWidth(source.size.width,source.size.height)}} onPointerDown={down} onPointerMove={move} onPointerUp={e=>{if(drag.current?.id===e.pointerId){move(e);drag.current=undefined;if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId)}}} onPointerCancel={()=>{drag.current=undefined}}>
     <img src={source.url} alt="用户选择的本机原图" draggable={false}/>
     {draftValid&&<div aria-hidden="true" className="kc-iw-crop-box" style={{left:draft.x/source.size.width*100+'%',top:draft.y/source.size.height*100+'%',width:draft.width/source.size.width*100+'%',height:draft.height/source.size.height*100+'%'}}/>}
    </div></div><label className="kc-iw-consent"><input type="checkbox" checked={draw} onChange={e=>setDraw(e.target.checked)}/>在原图上拖出裁剪框（完成后点击应用）</label><button type="button" disabled={!!job} onClick={()=>void downloadEditorFile(source.file,source.file.name).catch(e=>say(e instanceof Error?e.message:'无法下载原图'))}>下载未修改原图</button></section>
    <section><h3>已应用的结果预览</h3><small>{edit.size.width} × {edit.size.height} px · 旋转 {edit.rotation*90}°{edit.flipX?' · 水平翻转':''}{edit.flipY?' · 垂直翻转':''}</small><div className="kc-iw-result"><canvas ref={canvas} style={{width:displayWidth(edit.size.width,edit.size.height)}} role="img" aria-label="编辑结果预览">本地图片预览</canvas></div><p>预览按屏幕缩放显示；导出使用所选的完整输出像素尺寸。</p></section>
   </div>
   <fieldset disabled={!!job}><legend>2 · 裁剪（原图像素）</legend>
    <div className="kc-iw-fields">{(['x','y','width','height'] as const).map(k=><label key={k}>{({x:'左边 X',y:'上边 Y',width:'裁剪宽',height:'裁剪高'})[k]}<input type="number" aria-label={({x:'裁剪左边 X',y:'裁剪上边 Y',width:'裁剪宽度',height:'裁剪高度'})[k]} min={k==='x'||k==='y'?0:1} step="1" value={crop[k]} onChange={e=>setCrop(v=>({...v,[k]:e.target.value}))}/></label>)}</div>
    <div className="kc-iw-actions"><button type="button" className="kc-iw-primary" onClick={()=>attempt(()=>applyImageCrop(draft,source.size,edit))}>应用裁剪框</button>{presets.map(([name,w,h])=><button type="button" key={name} onClick={()=>attempt(()=>applyImageCrop(centerImageCrop(source.size,w,h),source.size,edit))}>居中裁剪 {name}</button>)}<button type="button" onClick={()=>attempt(()=>applyImageCrop({...source.size,x:0,y:0},source.size,edit))}>恢复完整取景</button></div>
    {!draftValid&&<p className="kc-iw-warning">草稿裁剪框超出原图或数值不合法；应用前不会改变已编辑画面。</p>}
   </fieldset>
   <fieldset disabled={!!job}><legend>3 · 方向与输出尺寸</legend><div className="kc-iw-actions"><button type="button" onClick={()=>attempt(()=>rotateImageRevision(edit,-1))}>左转 90°</button><button type="button" onClick={()=>attempt(()=>rotateImageRevision(edit,1))}>右转 90°</button><button type="button" aria-pressed={edit.flipX} onClick={()=>commit({...edit,flipX:!edit.flipX})}>水平翻转</button><button type="button" aria-pressed={edit.flipY} onClick={()=>commit({...edit,flipY:!edit.flipY})}>垂直翻转</button></div>
    <div className="kc-iw-fields"><label>输出宽（px）<input aria-label="输出宽度" type="number" min="1" max="4096" step="1" value={width} onChange={e=>updateSize('width',e.target.value)}/></label><label>输出高（px）<input aria-label="输出高度" type="number" min="1" max="4096" step="1" value={height} onChange={e=>updateSize('height',e.target.value)}/></label><label className="kc-iw-consent"><input type="checkbox" checked={lock} onChange={e=>setLock(e.target.checked)}/>保持裁剪后的画幅比例</label><button type="button" onClick={()=>attempt(()=>resizeImageRevision(edit,{width:int(width),height:int(height)}))}>应用输出尺寸</button></div>
    <div className="kc-iw-actions"><button type="button" disabled={history.index===0} onClick={()=>{setHistory(h=>h&&shiftImageHistory(h,-1));say('已撤销上一步编辑。')}}>撤销</button><button type="button" disabled={history.index>=history.entries.length-1} onClick={()=>{setHistory(h=>h&&shiftImageHistory(h,1));say('已重做下一步编辑。')}}>重做</button><button type="button" onClick={()=>commit(initialImageRevision(source.size))}>恢复初始参数</button><small>{history.index+1} / {history.entries.length} 个本机编辑版本（最多30）</small></div>
   </fieldset>
   <fieldset disabled={!!job}><legend>4 · 下载或另存实际副本</legend><div className="kc-iw-fields"><label>编码格式<select aria-label="后期导出格式" value={mime} onChange={e=>setMime(e.target.value as ImageOutputMime)}><option value="image/png">PNG（保留透明）</option><option value="image/webp">WebP（可调压缩）</option></select></label>{mime==='image/webp'&&<label>WebP 质量 {quality}%<input aria-label="WebP 质量" type="range" min="10" max="100" step="1" value={quality} onChange={e=>setQuality(Number(e.target.value))}/></label>}</div>
    <div className="kc-iw-actions"><button type="button" className="kc-iw-primary" onClick={()=>void deliver('download')}>下载编辑结果</button><button type="button" onClick={()=>void deliver('save')}>另存本机新作品</button><button type="button" onClick={()=>void deliver('bind')}>另存并插入 @素材</button></div><small>输出最多 4096×4096（保持所选尺寸、不暗中缩图），下载≤16 MiB；本机参考作品副本≤4 MiB。插入引用仅绑定本机作品，不发送媒体。</small>
   </fieldset>
  </>}
  {!!job&&job!=='save'&&<button type="button" onClick={()=>operation.current?.abort()}>取消本机操作</button>}
  {message&&<p role="status" className="kc-iw-status">{message}</p>}
  <footer><small>关闭后当前编辑参数不保留；原文件与已经另存、下载的作品保持不变。</small><button type="button" disabled={!!job} onClick={close}>完成</button></footer>
 </dialog>
}

import {useEffect,useRef,useState,type ReactNode} from 'react'
import {CaretDown,Plus,Image,VideoCamera,BookOpen,Folder,ArrowUpRight,ClockCounterClockwise,SlidersHorizontal,ArrowsOutSimple,ArrowsInSimple,NotePencil,Check,Key,X} from '@phosphor-icons/react'
import {extractImageFilesFromClipboard} from '../client/app/pasteImages'
import {clipSpec} from './creation'
import type {ReferenceImage} from './gateway'
import type {StudioLog,Work} from './workspace'

type Props={
 page:number; model:string; models:string[]; connected:boolean; all:boolean; busy:boolean; pending:boolean
 prompt:string; change:(value:string)=>void; select:(id:string)=>void; toggle:()=>void
 open:(n:number)=>void; connect:()=>void; gallery:()=>void; clear:()=>void
 parameters:ReactNode; summary:string; action:ReactNode; context:ReactNode; result:ReactNode
 files:(items:File[])=>void; references:ReferenceImage[]; remove:(i:number)=>void; picker:ReactNode; pick:()=>void
 logs:StudioLog[]; works:Work[]; resume:(w:Work)=>void; status:Record<StudioLog['status'],string>; date:(time:number)=>string
}
export function MediaPanel(p:Props){
 const [menu,setMenu]=useState(''),[search,filter]=useState(''),[expand,resize]=useState(false)
 const root=useRef<HTMLDivElement>(null)
 const image=p.page===1,locked=p.busy||p.pending
 useEffect(()=>{
   if(!menu)return
   function outside(e:Event){if(!root.current?.contains(e.target as Node))setMenu('')}
   function esc(e:KeyboardEvent){if(e.key==='Escape')setMenu('')}
   document.addEventListener('pointerdown',outside);document.addEventListener('keydown',esc)
   return ()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',esc)}
 },[menu])
 function popup(name:string){filter('');setMenu(menu===name?'':name)}
 const ids=p.models.filter(id=>id.toLowerCase().includes(search.toLowerCase().trim()))
 const logs=p.logs.filter(l=>l.kind===1||l.kind===2)
 return <div className="kc-layout">
   <section className="kc-center"><div className="kc-inner">
    {p.result}
    <div className="kc-head"><h2>创作台</h2>
      <button disabled={p.busy} onClick={()=>p.open(4)}><Folder/>管理素材</button>
      <button disabled={p.busy} onClick={()=>p.open(6)}><SlidersHorizontal/>项目工坊</button>
      <button disabled={locked} onClick={p.clear}><Plus/>新建</button>
    </div>
    <div className="ks-form kc-card" onDragOver={e=>{if(image)e.preventDefault()}} onDrop={e=>{
      e.preventDefault();if(image&&!locked&&e.dataTransfer.files.length)p.files(Array.from(e.dataTransfer.files))
    }}>
      <div className="kc-tabs">
        <button aria-pressed={image} disabled={p.busy} onClick={()=>!image&&p.open(1)}><Image/>图片生成</button>
        <button aria-pressed={!image} disabled={p.busy} onClick={()=>image&&p.open(2)}><VideoCamera/>视频生成</button>
        <button disabled={p.busy} onClick={()=>p.open(3)}><NotePencil/>写作</button>
        <button disabled={locked} onClick={p.gallery}><BookOpen/>提示词库</button>
      </div>
      {p.context}
      {image&&<><div className="kc-files">
        <label className="kc-upload"><Plus size={19}/>添加图片<input aria-label="添加图片" type="file" multiple accept="image/png,image/jpeg,image/webp" disabled={locked} onChange={e=>{
          if(e.target.files?.length)p.files(Array.from(e.target.files));e.target.value=''
        }}/></label>
        <button onClick={p.pick} disabled={locked}><Folder size={19}/>素材库</button>
        {p.references.map((r,i)=><button key={i} aria-label={'移除 '+r.name} disabled={locked} onClick={()=>p.remove(i)}>
          <img alt={r.name} src={'data:'+r.type+';base64,'+r.base64}/><X/>
        </button>)}
        <small>支持粘贴或拖入图片 · 最多 4 张</small>
      </div>{p.picker}</>}
      <div className="kc-input">
        <textarea aria-label="创作内容" disabled={locked} value={p.prompt} className={expand?'expanded':''}
          onChange={e=>p.change(e.target.value)} onPaste={e=>{
            if(!image||locked)return
            const files=extractImageFilesFromClipboard(e.clipboardData)
            if(files.length){e.preventDefault();p.files(files)}
          }} placeholder={image?'描述主体、场景和风格，或添加参考图进行编辑…':'描述画面中的动作、镜头运动和光线变化…'}/>
        <div><span>{p.prompt.length} 字</span><button aria-label={expand?'收起编辑':'展开编辑'} onClick={()=>resize(!expand)}>{expand?<ArrowsInSimple/>:<ArrowsOutSimple/>}</button></div>
      </div>
      <div className="kc-controls" ref={root}>
        <button aria-expanded={menu==='models'} disabled={locked} onClick={()=>p.connected?popup('models'):p.connect()}><span>{p.model||'选择模型'}</span><CaretDown/></button>
        <button aria-expanded={menu==='options'} disabled={locked} onClick={()=>popup('options')}><span>{p.summary}</span><CaretDown/></button>
        {menu&&<section className="kc-popup" aria-label={menu==='models'?'选择模型':'生成规格'}>
          <div className="kc-head"><b>{menu==='models'?'选择模型':'生成规格'}</b><button aria-label="关闭面板" onClick={()=>setMenu('')}><X/></button></div>
          {menu==='models'?<>
            <input type="search" aria-label="搜索可用模型" value={search} placeholder="搜索名称或模型 ID" onChange={e=>filter(e.target.value)}/>
            <label className="ks-inline"><input type="checkbox" checked={p.all} onChange={p.toggle}/>显示全部已授权模型</label>
            {!ids.length&&<p>没有匹配项，试试显示全部模型。</p>}
            {ids.map(id=>{const spec=clipSpec(id);return <button className="kc-choice" key={id} onClick={()=>{p.select(id);setMenu('')}}>
              {id}{spec&&<small>{spec.tier} · 最长 {spec.max} 秒</small>}{p.model===id&&<Check/>}
            </button>})}
          </>:p.parameters}
        </section>}
        <div className="kc-submit">{!p.connected?<button className="ks-action" onClick={p.connect}><Key/>连接 Kejicode</button>:p.action}</div>
      </div>
      <small>{p.connected?'提交生成会消耗账户额度，费用以当前分组计价为准。':'连接账户分组后可选择模型，编辑提示词不扣费。'}</small>
    </div>
   </div></section>
   <aside className="kc-log"><h3><ClockCounterClockwise/>创作记录</h3>
    {!logs.length&&<p>暂无创作记录</p>}
    {logs.slice(0,20).map(l=>{const w=p.works.find(x=>x.id===l.workId);return <button key={l.id} disabled={p.busy} onClick={()=>w?p.resume(w):p.open(7)}>
      <small>{l.kind===1?'图片':'视频'} · {p.date(l.createdAt)} · {p.status[l.status]}</small>
      <span>{l.prompt.slice(0,65)}</span><small>{l.model}</small></button>})}
    <button disabled={p.busy} onClick={()=>p.open(7)}>全部记录 <ArrowUpRight/></button>
   </aside>
 </div>
}

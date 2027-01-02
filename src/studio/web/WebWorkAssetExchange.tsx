import {useState} from 'react'
import type {Workspace,Work} from '../workspace'
import {archiveKind,workFile,workFileName,type WorkTarget} from './webWorkAssets'
import type {AssetHead} from './webAssetClient'
export function FromWork({works,disabled,onPrepare,clear}:{works:Work[];disabled:boolean;onPrepare:(f:File)=>void;clear:()=>void}){
 const [id,choose]=useState(''),[name,rename]=useState(''),[note,say]=useState('')
 const available=works.filter(w=>archiveKind(w)),w=available.find(w=>w.id===id)
 return <fieldset disabled={disabled}><legend>从本机作品归档</legend><p>只准备选中作品的文件，不附带原始提示词、项目编号或记录。只存远程链接的作品不列出，也不会代下载。</p>
 <label>本机可归档作品<select aria-label="本机可归档作品" value={w?.id||''} onChange={e=>{clear();const next=available.find(x=>x.id===e.target.value);choose(next?.id||'');rename(next?workFileName(next):'');say('')}}><option value="">选择一个本机作品</option>{available.map(x=><option value={x.id} key={x.id}>{x.prompt.slice(0,85)||'未命名'} · {({1:'图片',2:'视频',3:'正文'}[x.kind])}</option>)}</select></label>
 {w&&<><label>归档文件名<input aria-label="作品归档文件名" maxLength={100} value={name} onChange={e=>{clear();rename(e.target.value);say('')}}/></label><button onClick={()=>{try{const f=workFile(w,name);onPrepare(f);say('已准备文件，请在「存入一个文件」核对并确认。')}catch(e){say(e instanceof Error?e.message:'未准备文件。')}}}>预检此作品文件</button></>}{note&&<p role="status">{note}</p>}</fieldset>
}
export function ToWork({h,projects,onCopy}:{h:AssetHead;projects:Workspace['projects'];onCopy:(target?:WorkTarget)=>void}){
 const [show,set]=useState(false),[id,project]=useState(''),[s,stage]=useState('')
 const p=projects.find(x=>x.id===id),slot=p?.stages.find(x=>x.id===s)
 return <>{!show?<button onClick={()=>set(true)}>复制到本机作品库</button>:<div><p>这会在本浏览器保留一个独立作品。即使退出账户或删除账户文件，本机副本仍在。图片转为适合工坊编辑的本地副本；要保持原始字节请下载原文件。</p>
 <label>可选的本机工程<select aria-label="副本关联的本机工程" value={id} onChange={e=>{project(e.target.value);stage('')}}><option value="">只存本机作品库</option>{projects.map(x=><option key={x.id} value={x.id}>{x.title}</option>)}</select></label>
 {p&&<label>关联到工程阶段<select aria-label="副本关联的工程阶段" value={s} onChange={e=>stage(e.target.value)}><option value="">选择阶段</option>{p.stages.map(x=><option key={x.id} value={x.id}>{x.title}</option>)}</select></label>}
 <button disabled={!!id&&!slot||h.mime.startsWith('image/')&&h.bytes>15*1024*1024} onClick={()=>{onCopy(p&&slot?{projectId:p.id,stageId:slot.id}:undefined);set(false)}}>确认保存独立本机副本</button><button onClick={()=>set(false)}>不保留本机副本</button>{h.mime.startsWith('image/')&&h.bytes>15*1024*1024&&<p>超过本机图片处理的 15 MiB 上限，仍可下载原文件。</p>}</div>}</>
}

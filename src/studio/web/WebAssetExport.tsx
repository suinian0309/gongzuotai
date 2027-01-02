import {useState} from 'react'
import {equalAsset,exportMaxFiles,exportPlan} from './privateAssetExport'
import {fileSize} from './webAssetShelfModel'
import type {AssetHead} from './webAssetClient'
type Props={assets:AssetHead[];busy:boolean;exporting:boolean;onCancel:()=>void;onSave:(rows:AssetHead[])=>void}
export function WebAssetExport({assets,busy,exporting,onCancel,onSave}:Props){
 const [ids,set]=useState<string[]>([]),[choice,pick]=useState(''),[review,check]=useState<AssetHead[]>(),[note,say]=useState('')
 const rows=ids.flatMap(id=>assets.filter(a=>a.id===id)),free=assets.filter(a=>!ids.includes(a.id))
 const unchanged=!!review&&review.length===rows.length&&review.every((v,i)=>equalAsset(v,rows[i]))
 const reset=()=>{set([]);pick('');check(undefined);say('')}
 return <details className="kw-private-export" onToggle={e=>{if(!e.currentTarget.open){if(exporting)onCancel();else if(!busy)reset()}}}><summary>导出所选账户原文件 · ZIP</summary><p>选择 1–8 个文件，总计最多 24 MiB。预检只核对目录，不读取文件。ZIP 是明文，请在可信设备操作。</p>
 <fieldset disabled={busy}><legend>选择要带走的文件</legend><label>加入清单<select aria-label="待导出的账户文件" value={free.some(x=>x.id===choice)?choice:''} onChange={e=>{pick(e.target.value);check(undefined);say('')}}><option value="">选择一个文件</option>{free.map(a=><option key={a.id} value={a.id}>{a.name} · {fileSize(a.bytes)}</option>)}</select></label>
 <button disabled={!free.some(a=>a.id===choice)||rows.length>=exportMaxFiles} onClick={()=>{set([...rows.map(a=>a.id),choice]);pick('');check(undefined);say('')}}>加入导出清单</button>
 {rows.length>0&&<ol>{rows.map((x,i)=><li key={x.id}><span>{i+1}. {x.name} · {fileSize(x.bytes)}</span><button aria-label={'移出导出清单：'+x.name} onClick={()=>{set(ids.filter(id=>id!==x.id));check(undefined);say('')}}>移出</button></li>)}</ol>}
 <button disabled={!rows.length} onClick={()=>{try{const p=exportPlan(rows);check(rows.map(x=>({...x})));say('预检：'+rows.length+' 项，原文件 '+fileSize(p.size)+'。包内含原件和文件名/格式/字节清单，不含用户 ID、令牌、提示词或任务记录。文件本身可能带有作者和地点信息。')}catch(e){check(undefined);say(e instanceof Error?e.message:'预检失败。')}}}>预检导出清单</button>
 {note&&<p role="status">{note}</p>}{review&&<>{!unchanged&&<p>所选文件已变化，请重新预检。</p>}<button disabled={!unchanged} onClick={()=>{const approved=review;check(undefined);onSave(approved)}}>确认读取并下载 ZIP</button><button onClick={()=>{check(undefined);say('已取消确认，未读取所选文件。')}}>暂不导出</button></>}</fieldset>{exporting&&<button onClick={onCancel}>停止此次导出</button>}</details>
}

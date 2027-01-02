import {useEffect,useRef} from 'react'
import {ArrowLeft,ArrowRight} from '@phosphor-icons/react'
import type {RehearsalReview} from './webRehearsal'
import {summarizeRoleCounts} from './webInputRoleModel'
export function WebReviewDialog({value,error,cancel,confirm}:{value:RehearsalReview;error:string;cancel:()=>void;confirm:()=>void}){
 const ref=useRef<HTMLDialogElement>(null)
 useEffect(()=>{const d=ref.current;if(!d)return;if(!d.open)d.showModal();return()=>{if(d.open)d.close()}},[])
 return <dialog ref={ref} className="kw-dialog" aria-labelledby="kw-review-title" onCancel={e=>{e.preventDefault();cancel()}}><small>仅演示 · 非生产报价</small><h2 id="kw-review-title">核对本次演示</h2>
 <p>{value.label} · {value.mode}</p><p>{value.basis}，合计 <b>{value.total} 演示单位</b>。不会使用账户余额或发送生成请求。</p><p>需求将作为演示记录暂存在当前标签页，最长 24 小时。不要输入个人信息或未公开资料。</p><p className="kw-quoted">{value.draft.prompt}</p>
 {!!value.draft.localRoleInputs?.length&&<p aria-label="本机输入角色核对">本机装配：{summarizeRoleCounts(value.draft.localRoleInputs)}。仅核对角色和数量，不读取或发送媒体，不视为真实模型支持。</p>}
 {error&&<p role="alert">{error}</p>}<div><button autoFocus onClick={cancel}><ArrowLeft/> 返回修改</button><button className="kw-primary" onClick={confirm}>确认本机演示 <ArrowRight/></button></div></dialog>
}
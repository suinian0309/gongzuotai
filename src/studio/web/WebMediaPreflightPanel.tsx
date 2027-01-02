import {useEffect,useState} from 'react'
import {inspectMediaPreflight,type MediaPreflightContext} from './webMediaPreflight'
import './webMediaPreflight.css'

type Props={context:MediaPreflightContext;prompt:string;referenceCount:number;pendingPrefill:boolean;onOpenTasks:()=>void}
const label={checked:'已核对',missing:'待补充',blocked:'未符合'}
export function WebMediaPreflight({context,prompt,referenceCount,pendingPrefill,onOpenTasks}:Props){
 // No provider polling. This timer only refreshes local snapshot expiry presentation.
 const [now,setNow]=useState(Date.now)
 useEffect(()=>{setNow(Date.now());if(!context.quote)return
 const timer=setTimeout(()=>setNow(Date.now()),Math.max(0,120000-(Date.now()-Date.parse(context.quote.quotedAt))))
 return()=>clearTimeout(timer)},[context.quote])
 const result=inspectMediaPreflight({context,prompt,referenceCount,pendingPrefill,now})
 return <details className="kw-media-readiness" aria-label="受限视频创建前置核对">
  <summary><b>视频创建前置核对</b><span>正式创建关闭</span></summary>
  <p>根据 1 月 2 日服务端候选的实际限制做本机检查。Web 尚未完成正式专用应用登记；服务端运行配置与源码放行门控关闭。<strong>即便下列检查全部符合，也不能下单。</strong></p>
  <ul aria-label="媒体前置条件">{result.checks.map(x=><li key={x.key} data-check={x.key} data-state={x.state}><b>{label[x.state]}</b><span>{x.message}</span></li>)}</ul>
  <p role="status">{result.prerequisitesChecked?'本机可核对的前置条件已符合当前候选；真实创建仍关闭。':'本机前置条件尚未齐全；真实创建仍关闭。'} 当前提示词 {result.promptBytes} / 8192 字节。未创建操作号、未发送正文、未扣费。</p>
  <aside aria-label="未知任务后续处理"><h4>已有任务结果未知怎么办？</h4><p>若曾从正式入口取得原组与操作号，而后出现超时、断开、409 或未找到（404），保留原组和原操作号，查自己的原始账务回执。404 不证明未扣费，不能换号、换组或自动重发。本站本次只读核对不会创建新操作。</p><button type="button" onClick={onOpenTasks}>去核对已有任务回执</button></aside>
 </details>
}

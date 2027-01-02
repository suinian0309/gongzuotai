import {useEffect,useRef,useState} from 'react'

export type VideoAccountingState='reserved'|'sending'|'review'|'submitted'|'capture'|'refund'|'settled'|'refunded'
export type VideoTaskReceipt={operationId:string;taskId:string;model:string;seconds:number;resolution:string;prechargedAmount:string;state:VideoAccountingState;status:string;createdAt:string;automaticRetry:false}
export type TaskReceiptQuery=(q:{kind:'task';groupId:number;operationId:string})=>Promise<VideoTaskReceipt>
export const isOperationId=(s:string)=>/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(s)
const accounting:Record<VideoAccountingState,string>={
 reserved:'已记录预扣意图',sending:'发送阶段，结果未明',review:'本地待核对',submitted:'已记录提交，结果待核对',
 capture:'待正式结算',refund:'待退款处理',settled:'本地账务已结算',refunded:'本地已记录退款'
}
function receiptError(e:unknown){
 const m=String(e)
 if(m.includes('HTTP 404'))return '当前应用绑定和原组内未查到该记录（404）。这不是上游明确拒绝，也不能证明没有产生费用。请在原站点账单核对。'
 if(m.includes('HTTP 401'))return '授权已失效（401）。请退出并重新选择任务回执权限后授权；不会改用 API Key。'
 if(m.includes('HTTP 403'))return '当前应用、组或任务回执权限已不足（403）。请用原站点已授权账号核对。'
 if(m.includes('HTTP 409'))return '任务原绑定未就绪或不可用（409）；不会创建新绑定或订单，请到原站点核对。'
 if(m.includes('每秒最多'))return '查询过快，请稍后手动查询同一操作号。'
 return '本次回执未取得或数据不符合合同。结果未知，请核对原站点记录，不得因此重新创建任务。'
}
export function TaskReceiptPanel({groupId,ready,directoryLoaded,query,disabled,onSessionInvalid,onCanvasReview}:{groupId:number;ready:boolean;directoryLoaded:boolean;query:TaskReceiptQuery;disabled?:boolean;onSessionInvalid?:()=>void;onCanvasReview?:(receipt:VideoTaskReceipt)=>void}){
 const [operation,setOperation]=useState(''),[receipt,setReceipt]=useState<VideoTaskReceipt>(),[busy,setBusy]=useState(false),[note,setNote]=useState('')
 const serial=useRef(0)
 useEffect(()=>()=>{serial.current++},[])
 const available=ready&&Number.isSafeInteger(groupId)&&groupId>0
 const valid=isOperationId(operation)
 const style={maxWidth:'100%',minHeight:44}
 async function read(){
   if(!available||!valid||busy||disabled)return
   const id=++serial.current,input=operation;setBusy(true);setReceipt(undefined);setNote('')
   try{
     const result=await query({kind:'task',groupId,operationId:input})
     if(id!==serial.current)return
     if(result.operationId!==input||result.automaticRetry!==false||!Object.hasOwn(accounting,result.state))throw Error('invalid receipt')
     setReceipt(result)
   }catch(e){if(id===serial.current){setNote(receiptError(e));if(String(e).includes('HTTP 401'))onSessionInvalid?.()}}
   finally{if(id===serial.current)setBusy(false)}
 }
 return <section aria-label="视频任务账务回执" style={{border:'1px solid #e1e5eb',borderRadius:8,padding:12,marginBlock:10,overflowWrap:'anywhere'}}>
 <h4>视频任务本地账务回执（只读）</h4>
 <p>仅查已存在的原操作。请先主动读取授权分组，选择实际创建任务时的组，再粘贴创建回执里的规范小写 UUIDv4 操作号。网关任务 ID（video_proxy_…）不是操作号。</p>
 {!directoryLoaded?<p role="status">尚未读取当前授权分组，请先读取分组目录。</p>:!ready?<p role="status">当前应用未开通任务回执，或没有可确认的既有绑定。刷新分组后仍不可查，请用原站点账号核对。</p>:
 !available?<p role="status">请选择原创建分组。</p>:<><p>本次只在当前授权组 #{groupId} 内查找。</p><label>已有操作号<input aria-label="已有操作号" style={{...style,display:'block',width:'100%',fontFamily:'monospace'}} value={operation} disabled={disabled||busy} maxLength={64} autoComplete="off" spellCheck={false} placeholder="填写原始 UUIDv4" onChange={e=>{setOperation(e.target.value.trim());setReceipt(undefined);setNote('')}}/></label>
 {operation&&!valid&&<p role="status">操作号格式不符。不会生成新号、转换网关任务 ID 或批量查询。</p>}
 <button type="button" style={style} disabled={!available||!valid||busy||disabled} onClick={()=>void read()}>{busy?'正在读取本地账务…':'手动查询原操作回执'}</button></>}
 {receipt&&<dl aria-label="原操作账务回执" style={{display:'grid',gap:6}}>
 <dt>原操作号</dt><dd>{receipt.operationId}</dd><dt>网关任务 ID</dt><dd>{receipt.taskId}</dd><dt>原请求规格</dt><dd>{receipt.model} · {receipt.seconds} 秒 · {receipt.resolution}</dd>
 <dt>本地账务状态</dt><dd><strong>{accounting[receipt.state]}</strong>（{receipt.state}）</dd><dt>站点记录任务状态</dt><dd>{receipt.status}（本地记录，非实时上游）</dd>
 <dt>原预扣金额（USD）</dt><dd>{receipt.prechargedAmount} USD。此字段不是当前报价、实付金额或独立退款金额。</dd>
 <dt>创建时间</dt><dd>{new Date(receipt.createdAt).toLocaleString()}</dd></dl>}
 {receipt&&onCanvasReview&&<button type="button" disabled={busy||disabled} onClick={()=>onCanvasReview(receipt)}>将已读取原回执带到画布核对</button>}
 {note&&<p role="status">{note}</p>}
 <small>只显示当前应用与选中组的本地账本快照；没有上游轮询、下载、创建或再次提交。查询失败、未找到或未知状态都不意味着可以重发。操作号只留在当前页面内存。</small>
 </section>
}

import {useMemo} from 'react'
import type {CatalogAccessResult,CatalogAccessState} from './webCatalogAccessClient'
const accessCopy:Record<CatalogAccessState,[string,string]>={
 unchecked:['尚未核对目录授权','本站登录不等于模型目录授权。请按需检查；此页初次打开不读取账户、分组、模型或价格。'],
 granted:['目录读取与报价授权已核对','授权仅用于读取原组目录、规格和本站售价；不是生成授权，不创建 API Key，不扣费。'],
 'grant-required':['账户已登录 · 独立目录未授权','独立权限尚未授予、已经撤回或到期；本站不会依据登录自动取得它。请本人在授权管理页确认。'],
 'grant-expired':['目录授权已到期','本站目录授权已达到返回的有效期，已有分组、模型、对比及价格快照立即隐藏。原账户登录需另行核对。'],
 'permission-changed':['目录或原组权限已变更','本站拒绝了后续读取，旧目录和售价已清除；无法仅凭拒绝判定撤回原因。请重新核对独立授权。'],
 'signed-out':['尚未登录本站','先登录本站账户，再单独同意只读目录。没有登录或授权不会查询模型。'],
 expired:['本站账户会话已过期','账户会话和其目录授权均不再使用。请重新登录，完成独立授权。'],
 unavailable:['当前入口未登记 Web 专用目录','本站尚未注册 Web 目录服务，或此入口不支持专用合同；不会降级到通用网关或使用自行填写的 Key。'],
 offline:['设备离线','缓存目录已隐藏；恢复网络后手动重新核对。'],
 'network-error':['无法连接本站授权服务','未取得能够验证的新状态，旧目录及价格不会继续展示。'],
 'service-error':['本站授权状态暂不可用','本次没有确认权限；不会读取模型或启动生成。'],
 'invalid-response':['本站授权状态未通过核对','响应不符合专用合同，不会使用旧目录或转向其他服务。'],
 aborted:['读取已取消','可按需重新检查，不会自动重试。']
}
export function WebCatalogAccessStatus({state,access,busy,onCheck,onLeave}:{state:CatalogAccessState;access?:CatalogAccessResult;busy:boolean;onCheck:()=>void;onLeave:()=>void}){
 const [title,detail]=accessCopy[state]
 const expiresAt=access?.state==='granted'?access.expiresAt:undefined
 const expiry=useMemo(()=>expiresAt!==undefined?new Date(expiresAt).toLocaleString():undefined,[expiresAt])
 const manage=['granted','grant-required','grant-expired','permission-changed'].includes(state)
 const signin=state==='signed-out'||state==='expired'
 return <div className="kw-catalog-access" data-access-state={state} aria-label="独立目录授权状态">
  <div className="kw-catalog-access-title"><strong aria-live="polite">{title}</strong><span>{state==='granted'?'只读':state==='unchecked'?'未核对':'未开放读取'}</span></div>
  <p>{detail}</p>
  {expiry&&expiresAt!==undefined&&state==='granted'&&<p><small>{access?.state==='granted'&&access.environment==='b-test'?'测试环境':'正式环境'} · 授权有效期至本机时间 <time dateTime={new Date(expiresAt).toISOString()}>{expiry}</time>；离开当前窗口或权限变化时清除已读数据。</small></p>}
  <div className="kw-catalog-access-actions"><button type="button" disabled={busy} onClick={onCheck}>{state==='granted'?'重新核对目录授权':'检查目录授权'}</button>
   {manage&&<a href="/studio/identity/catalog" target="_blank" rel="noopener noreferrer" onClick={onLeave}>{state==='granted'?'管理或撤销独立授权':'单独授权目录与报价'}（新窗口）</a>}
   {signin&&<a href="/studio/identity" target="_blank" rel="noopener noreferrer" onClick={onLeave}>前往本站登录（新窗口）</a>}
  </div>
  {(manage||signin)&&<small>授权页另开，不携带当前草稿或本机素材。本人操作完成后返回这里重新核对。</small>}
 </div>
}

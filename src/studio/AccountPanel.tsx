import {useEffect,useState} from 'react'
import {CatalogPanel,type CatalogLevel,type CatalogBridge,type CatalogDraft} from './CatalogPanel'
export type {CatalogDraft} from './CatalogPanel'
export type AccountProfile={catalogAccess?:CatalogLevel;signedIn:boolean;pending?:boolean;failed?:boolean;name?:string;balance?:string|null;currency?:string;billingMode?:'wallet'|'subscription';requests?:number|null;appActualCost?:string|null;expiresAt?:number;subscription?:{dailyLimit?:string|null;weeklyLimit?:string|null;monthlyLimit?:string|null;startsAt?:string;expiresAt?:string};remoteRevoked?:boolean}
type AccountBridge={accountCatalog?:CatalogBridge;accountLogin?:(level?:CatalogLevel)=>Promise<AccountProfile>;accountProfile?:()=>Promise<AccountProfile>;accountLogout?:()=>Promise<AccountProfile>}
type DshFlow={flowId:string;authorizationUrl:string;pending:true;expiresAt:number}
export type DshAccountTransport={capability:()=>Promise<{available:boolean}>;start:()=>Promise<DshFlow>;profile:(flowId:string)=>Promise<AccountProfile>;logout:(flowId:string)=>Promise<AccountProfile>}
let localDshFlow:DshFlow|undefined
function safeAuthFlow(value:DshFlow){
 try{const u=new URL(value.authorizationUrl);return /^[A-Za-z0-9_-]{43}$/.test(value.flowId)&&u.origin==='https://test.kejicode.cn'&&u.pathname==='/app-oauth/authorize'&&u.searchParams.get('client_id')==='gongzuotai'&&u.searchParams.get('redirect_uri')==='http://127.0.0.1:48151/oauth/callback'&&u.searchParams.get('code_challenge_method')==='S256'&&value.expiresAt>Date.now()}catch{return false}
}
export function AccountPanel({disabled,dsh,onPickCatalog}:{disabled?:boolean;dsh?:DshAccountTransport;onPickCatalog?:(draft:CatalogDraft)=>void}){
 const bridge=(window as Window&{studio?:AccountBridge}).studio
 const isAndroid=!!(window as Window&{StudioAndroid?:unknown}).StudioAndroid
 const [profile,setProfile]=useState<AccountProfile>({signedIn:false}),[busy,setBusy]=useState(false),[notice,setNotice]=useState('')
 const [level,setLevel]=useState<CatalogLevel>('profile')
 const [flow,setFlow]=useState(localDshFlow),[available,setAvailable]=useState(false)
 useEffect(()=>{if(!dsh||isAndroid)return;let alive=true;dsh.capability().then(r=>{if(alive)setAvailable(r.available===true)}).catch(()=>{if(alive)setAvailable(false)});return()=>{alive=false}},[dsh,isAndroid])
 async function exercise(op:'login'|'profile'|'logout'){
   if(disabled||busy)return
   setBusy(true);setNotice('')
   try{
    let result:AccountProfile
    if(dsh&&!isAndroid){
      if(!available)throw Error('DSH本机授权服务尚未登记')
      if(op==='login'){
       const value=await dsh.start()
       if(!safeAuthFlow(value))throw Error('Host授权参数无效')
       localDshFlow=value;setFlow(value);setNotice('请点击下面的授权链接并在浏览器同意，然后返回刷新账户状态。');return
      }
      if(!flow)throw Error('请先创建授权')
      result=await (op==='profile'?dsh.profile(flow.flowId):dsh.logout(flow.flowId))
      if(op==='logout'||result.failed||!result.signedIn&&!result.pending){localDshFlow=undefined;setFlow(undefined)}
    }else{
      const fn=op==='login'?bridge?.accountLogin:op==='profile'?bridge?.accountProfile:bridge?.accountLogout
      if(!fn)throw Error('当前平台尚未接通经登记的回调')
      result=op==='login'?await bridge!.accountLogin!(level):await fn()
    }
    setProfile(result)
    setNotice(op==='logout'?(result.remoteRevoked===false?'本地会话已清除，远端撤销未确认':'已退出账户'):result.signedIn?'已获取测试站账户信息':result.pending?'等待浏览器授权确认':'尚未授权')
   }catch{setNotice('B 测试站授权或查询失败，请确认公共客户端已登记并部署、浏览器同意和本机回调端口可用。不会回落生产站。')}
   finally{setBusy(false)}
 }
 const nativeCatalog=!dsh&&!isAndroid&&!!bridge?.accountCatalog
 const enabled=!!bridge?.accountLogin||!!dsh&&available&&!isAndroid
 return <section className="ks-settings-panel"><small>KEJICODE ACCOUNT · B TEST</small><h3>站点账号与余额</h3><p>B 测试环境 · 只读 OAuth 授权，不调用收费模型、不输出令牌。</p>
 {enabled?<>{profile.signedIn?<><strong>{profile.name||'已授权用户'}</strong><p>{profile.billingMode==='subscription'?'订阅计费':'账户余额'}：{profile.balance==null?'以订阅额度为准':profile.balance+' '+(profile.currency||'USD')}</p><p>请求数：{profile.requests??'未返回'} · 应用消费：{profile.appActualCost??'未返回'}</p>{profile.subscription&&<p>日 / 周 / 月限额：{profile.subscription.dailyLimit??'未提供'} / {profile.subscription.weeklyLimit??'未提供'} / {profile.subscription.monthlyLimit??'未提供'}</p>}<button disabled={disabled||busy} onClick={()=>void exercise('profile')}>刷新账户与余额</button><button disabled={disabled||busy} onClick={()=>void exercise('logout')}>退出授权</button>{nativeCatalog&&profile.catalogAccess&&profile.catalogAccess!=='profile'&&<CatalogPanel query={bridge!.accountCatalog!} onPick={onPickCatalog} disabled={disabled||busy} level={profile.catalogAccess} onSessionInvalid={()=>{setProfile({signedIn:false});setNotice('任务回执授权已失效（401），请重新明确同意。旧回执已从当前页面清除。')}}/>}</>:<>{nativeCatalog&&<p><label>本次授权范围 <select value={level} disabled={disabled||busy} onChange={e=>setLevel(e.target.value as CatalogLevel)}><option value="profile">仅账号、余额、用量</option><option value="catalog">另读分组和模型目录</option><option value="specs">另读目录与视频规格</option><option value="quote">另读目录、视频规格与售价</option><option value="tasks">另读目录、规格与已有任务回执（不含售价/创建）</option></select></label>{level==='tasks'&&<small> 本次申请账号资料、余额、用量、分组模型目录、视频规格、既有任务回执；不申请报价、生成、创建或重发权限。需重新明确授权。</small>}</p>}<button className="ks-action" disabled={disabled||busy||!!flow&&!bridge?.accountLogin} onClick={()=>void exercise('login')}>{busy?'等待授权…':'使用 B 测试站账号登录'}</button>
 {dsh&&flow&&safeAuthFlow(flow)&&<p><a href={flow.authorizationUrl} target="_blank" rel="noopener noreferrer">打开 B 站点授权页面（系统浏览器）</a></p>}
 {(!dsh||flow)&&<button disabled={disabled||busy} onClick={()=>void exercise('profile')}>查询当前授权</button>}
 {flow&&<button disabled={disabled||busy} onClick={()=>void exercise('logout')}>取消或退出本次授权</button>}</>}</>:<p>{isAndroid?'Android 尚未登记并验证专属 HTTPS App Link，原生账户登录禁用；保留 API Key。':dsh?'DSH 本机 Origin 尚未配置或 Host 信任检查未通过；账户登录禁用。':'当前平台未提供受信任的原生账户回调。'}</p>}
 {notice&&<p role="status">{notice}</p>}<small>现有 API Key 连接入口保持独立；仅连接 B 测试站，实际可用性取决于测试站部署和本机回调。</small></section>
}

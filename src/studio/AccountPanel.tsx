import {useState} from 'react'
type AccountProfile={signedIn:boolean;name?:string;balance?:string|null;currency?:string;billingMode?:'wallet'|'subscription';requests?:number|null;appActualCost?:string|null;expiresAt?:number;subscription?:{dailyLimit?:string|null;weeklyLimit?:string|null;monthlyLimit?:string|null;startsAt?:string;expiresAt?:string};remoteRevoked?:boolean}
type AccountBridge={accountLogin?:()=>Promise<AccountProfile>;accountProfile?:()=>Promise<AccountProfile>;accountLogout?:()=>Promise<AccountProfile>}
export function AccountPanel({disabled}:{disabled?:boolean}){
 const bridge=(window as Window&{studio?:AccountBridge}).studio
 const [profile,setProfile]=useState<AccountProfile>({signedIn:false}),[busy,setBusy]=useState(false),[notice,setNotice]=useState('')
 async function exercise(op:'login'|'profile'|'logout'){
   if(disabled||busy)return
   const fn=op==='login'?bridge?.accountLogin:op==='profile'?bridge?.accountProfile:bridge?.accountLogout
   if(!fn){setNotice('当前平台尚未接通经登记的原生账户回调');return}
   setBusy(true);setNotice('')
   try{const result=await fn();setProfile(result);setNotice(op==='logout'?(result.remoteRevoked===false?'本地会话已清除，远端撤销未确认':'已退出账户'):result.signedIn?'已获取测试站账户信息':'尚未授权')}
   catch{setNotice('测试站授权或查询失败，请确认站点 OAuth 候选已部署、客户端已登记、浏览器同意并且本地回调端口可用。不会回落到生产站。')}
   finally{setBusy(false)}
 }
 return <section className="ks-settings-panel"><small>KEJICODE ACCOUNT · B TEST</small><h3>站点账号与余额</h3><p>B 测试环境 · 独立 OAuth 授权。当前只读账号、余额和用量，不发送生成请求或写入令牌。</p>
 {bridge?.accountLogin?<>{profile.signedIn?<><strong>{profile.name||'已授权用户'}</strong><p>{profile.billingMode==='subscription'?'订阅计费':'账户余额'}：{profile.balance==null?'以订阅额度为准':profile.balance+' '+(profile.currency||'USD')}</p><p>请求数：{profile.requests??'未返回'} · 应用消费：{profile.appActualCost??'未返回'}</p>{profile.subscription&&<p>日 / 周 / 月限额：{profile.subscription.dailyLimit??'未提供'} / {profile.subscription.weeklyLimit??'未提供'} / {profile.subscription.monthlyLimit??'未提供'}</p>}<button disabled={disabled||busy} onClick={()=>void exercise('profile')}>刷新账户与余额</button><button disabled={disabled||busy} onClick={()=>void exercise('logout')}>退出授权</button></>:<button className="ks-action" disabled={disabled||busy} onClick={()=>void exercise('login')}>{busy?'等待浏览器授权…':'使用 B 测试站账号登录'}</button>}</>:<p>当前平台原生授权尚待接通（DSH / Android）；不内置 client secret，不使用生产账户替代。</p>}
 {notice&&<p role="status">{notice}</p>}<small>现有 API Key 连接入口仍独立；账户授权与生成权限分离。B 公共客户端部署和三端联调待验。</small></section>
}

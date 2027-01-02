// Optional first-party Web login transport. Never mounted or registered by default.
// No network client, password handler, browser token, desktop callback or alternate wallet.
'use strict'
const { randomBytes, createHash } = require('node:crypto')
const { webSession } = require('./web-account-routes.cjs')
const ROOT = '/studio/identity', START = ROOT + '/start', CB = ROOT + '/callback', END = ROOT + '/logout'
const fixedScopes = Object.freeze(['balance:read','profile','usage:read'])
const random = () => randomBytes(32).toString('base64url')
const ref = v => typeof v === 'string' && /^[A-Za-z0-9_.:-]{1,160}$/.test(v)
const sameList = (a,b) => Array.isArray(a) && a.length===b.length && [...a].sort().every((x,i)=>x===b[i])
const esc = s => s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
function pin(origin, ep) {
  const u=new URL(ep)
  if(u.origin!==origin||u.username||u.password||u.search||u.hash||ep!==u.href||u.pathname.includes('%')||u.pathname==='/') throw Error('Invalid registered endpoint')
  return ep
}
function headers(res) {
  res.setHeader('Cache-Control','private, no-store, max-age=0')
  res.setHeader('Pragma','no-cache'); res.setHeader('Vary','Cookie')
  res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('X-Frame-Options','DENY');res.setHeader('Cross-Origin-Resource-Policy','same-origin')
  res.setHeader('Content-Security-Policy',"default-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'")
}
function say(res,status,msg){res.statusCode=status;res.setHeader('Content-Type','text/plain; charset=utf-8');res.end(msg)}
function to(res,url){res.statusCode=303;res.setHeader('Location',url);res.end()}
function cfg(registration) {
  const reg=webSession.siteOf(registration)
  const origin=webSession.canonicalOrigin(registration.origin)
  if(!origin||origin.protocol!=='https:'||origin.hostname.includes('*')||new URL(reg.issuer).hostname.includes('*')||registration.clientType!=='web'||registration.callback!==origin.origin+CB||
     registration.registrationVerified!==true||!sameList(registration.scopes,fixedScopes)||reg.clientId==='desktop_public')throw Error('Explicit verified Web registration required')
  const endpoint=pin(reg.issuer,registration.authorizationEndpoint)
  return Object.freeze({...reg,origin:origin.origin,host:origin.host,callback:registration.callback,authorizationEndpoint:endpoint})
}
const identityHeaders=['authorization','x-user','x-user-id','x-forwarded-user','x-tenant','x-tenant-id','x-session-id','x-kejicode-group','x-group-id','x-region','x-site']
function validContext(x){return x&&ref(x.browserRef)&&ref(x.generation)}
function view(res,signed,site,catalogEntry){
  // Preserve Origin on same-site form POSTs without forwarding a referrer across origins.
  res.setHeader('Referrer-Policy','same-origin')
  // A start form redirects to this one registered authorization service; no wildcard destinations.
  res.setHeader('Content-Security-Policy',"default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self' "+site.issuer)
  res.statusCode=200;res.setHeader('Content-Type','text/html; charset=utf-8')
  const detail=signed?'本浏览器已登录。退出会使本次会话失效。':'登录后仅查看账户、余额和用量。此操作不生成作品、不扣费。'
  const action=signed?END:START, btn=signed?'退出此会话':'继续到本站授权'
  res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Studio · 账户授权</title><main><h1>Studio 账户</h1><p>'+detail+'</p><p>已登记授权站：'+esc(site.issuer)+'</p><form method="post" action="'+action+'"><button type="submit">'+btn+'</button></form>'+(signed&&catalogEntry?'<p><a href="/studio/identity/catalog">单独授权目录与报价</a></p>':'')+'<p><a href="/">返回工作台</a></p></main></html>')
}
/**
 * The host owns the real login, browser cookie, transaction store and upstream token lifecycle.
 * new/resolve context and close/rotate are server-side only; cookie issuance after authentication is
 * delegated exclusively to commitSession, which MUST compare the exact live generation atomically.
 * consume is an atomic, exact-browser/state/site/generation one-shot. Never take identity from URL.
 */
function createWebIdentityRoutes({registration,authority,provider,clock=Date.now,timeoutMs=8000,catalogEntry=false}={}) {
  let site
  if(registration||authority||provider) {
    if(!registration||!authority||!provider)throw Error('Incomplete Web identity registration')
    site=cfg(registration)
    for(const key of ['context','putAttempt','takeAttempt','commitSession','endSession','isSignedIn'])
      if(typeof authority[key]!=='function')throw Error('Missing host session operation')
    for(const key of ['redeem','discard'])if(typeof provider[key]!=='function')throw Error('Missing host provider operation')
  }
  if(!Number.isInteger(timeoutMs)||timeoutMs<100||timeoutMs>30000)throw Error('Invalid timeout')
  return async function route(req,res){
    const raw=req.url||'', path=raw.split('?')[0]
    if(![ROOT,START,CB,END].includes(path))return false
    headers(res)
    if(!site){say(res,501,'此站尚未登记 Web 登录。');return true}
    if(!req.socket?.encrypted||req.headers.host!==site.host||identityHeaders.some(k=>req.headers[k]!==undefined)){
      say(res,403,'未授权的站点。');return true
    }
    const method=(path===START||path===END)?'POST':'GET'
    if(req.method!==method){res.setHeader('Allow',method);say(res,405,'不支持的操作。');return true}
    if(req.headers['transfer-encoding']||(req.headers['content-length']??'0')!=='0'||raw.length>4096||path!==CB&&raw!==path){
      say(res,400,'请求格式不正确。');return true
    }
    if(method==='POST'&&(req.headers.origin!==site.origin||req.headers['sec-fetch-site']&&req.headers['sec-fetch-site']!=='same-origin')){
      say(res,403,'请从本工作台操作。');return true
    }
    const controller=new AbortController(), {signal}=controller, timer=setTimeout(()=>controller.abort(),timeoutMs)
    const close=()=>{if(!res.writableEnded)controller.abort()};res.once('close',close)
    const call=(f)=>webSession.bounded(f,signal)
    let grant
    try{
      // Only the entry page can bootstrap a fresh first-party browser context.
      const ctx=await call(()=>authority.context(req,res,{site,bootstrap:path===ROOT,signal}))
      if(!validContext(ctx)){say(res,401,'请从工作台账户入口重新登录。');return true}
      const browser={browserRef:ctx.browserRef,generation:ctx.generation}
      if(path===ROOT){const signed=await call(()=>authority.isSignedIn(browser,{site,signal}));if(typeof signed!=='boolean')throw Error('Invalid session response');view(res,signed,site,catalogEntry===true);return true}
      if(path===END){
        const done=await call(()=>authority.endSession(browser,{site,signal,req,res}))
        if(done!==true){say(res,401,'会话已变更，请刷新。');return true}
        to(res,ROOT);return true
      }
      if(path===START){
        const state=random(),verifier=random(),until=clock()+300000
        const attempt={state,verifier,expiresAt:until,...browser,issuer:site.issuer,clientId:site.clientId,
          callback:site.callback,region:site.region,tenantId:site.tenantId,environment:site.environment,scopes:[...fixedScopes]}
        const stored=await call(()=>authority.putAttempt(attempt,{site,signal}))
        if(stored!==true){say(res,409,'会话已变更，请重新开始。');return true}
        const u=new URL(site.authorizationEndpoint)
        u.search=new URLSearchParams({response_type:'code',client_id:site.clientId,redirect_uri:site.callback,
          scope:fixedScopes.join(' '),state,code_challenge_method:'S256',code_challenge:createHash('sha256').update(verifier,'ascii').digest('base64url')}).toString()
        to(res,u.href);return true
      }
      const q=new URL(raw,site.origin).searchParams, state=q.get('state')
      if(!state||!/^[A-Za-z0-9_-]{43}$/.test(state)||[...q.keys()].some(k=>!['state','code','iss','error'].includes(k)||q.getAll(k).length!==1)){
        say(res,400,'授权返回格式无效。');return true
      }
      // The trusted authority consumes only an attempt bound to this hosting site AND browser.
      const a=await call(()=>authority.takeAttempt({state,...browser},{site,signal}))
      if(!a||a.state!==state||a.browserRef!==browser.browserRef||a.generation!==browser.generation||
         a.tenantId!==site.tenantId||a.region!==site.region||a.environment!==site.environment||
         a.callback!==site.callback||a.issuer!==site.issuer||a.clientId!==site.clientId||!sameList(a.scopes,fixedScopes)||
         !Number.isSafeInteger(a.expiresAt)||a.expiresAt<=clock()||typeof a.verifier!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(a.verifier)){
         say(res,401,'本次授权无效或已过期。');return true
      }
      if(q.has('iss')&&q.get('iss')!==site.issuer){say(res,401,'授权站点不匹配。');return true}
      if(q.has('error')){say(res,403,'授权未完成，可返回工作台重新开始。');return true}
      const code=q.get('code')
      if(typeof code!=='string'||!/^[A-Za-z0-9_.~-]{1,2048}$/.test(code)){say(res,400,'未收到有效授权码。');return true}
      // provider is a registered, server-only issuer integration. Never return grant or grantRef to browser.
      grant=await call(()=>provider.redeem({code,verifier:a.verifier,site,scopes:[...fixedScopes],signal}))
      if(!grant||!ref(grant.grantRef)||grant.issuer!==site.issuer||grant.clientId!==site.clientId||grant.region!==site.region||
         grant.tenantId!==site.tenantId||grant.environment!==site.environment||typeof grant.subject!=='string'||!/^u_[1-9][0-9]{0,30}$/.test(grant.subject)||
         !sameList(grant.scopes,fixedScopes)||!Number.isSafeInteger(grant.expiresAt)||grant.expiresAt<=clock()){
        say(res,401,'授权主体或范围不匹配。');return true
      }
      if(await call(()=>authority.commitSession(browser,grant,{site,signal,req,res}))!==true){
        say(res,409,'会话已变更，请从工作台重新登录。');return true
      }
      grant=undefined;to(res,ROOT);return true
    }catch{if(!res.destroyed&&!res.writableEnded)say(res,503,'授权服务暂不可用。');return true}
    finally{
      clearTimeout(timer);res.off('close',close)
      if(grant&&ref(grant.grantRef))try{await provider.discard(grant.grantRef,{site})}catch{/* Host owns cleanup/reconciliation. Never log a credential. */}
    }
  }
}
module.exports={createWebIdentityRoutes,IDENTITY_PATH:ROOT,IDENTITY_START:START,IDENTITY_CALLBACK:CB,IDENTITY_LOGOUT:END}

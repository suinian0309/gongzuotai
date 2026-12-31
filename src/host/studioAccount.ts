import {createServer,type IncomingMessage,type ServerResponse,type Server} from 'node:http'
import {randomBytes,createHash,timingSafeEqual} from 'node:crypto'
import {
  STUDIO_OAUTH_CLIENT,STUDIO_OAUTH_CALLBACK,buildAuthorizeUrl,validateAccountCallback,
  buildCodeForm,buildRevokeForm,parseAccountTokens,parseAccountIdentity,parseAccountUsage,
  accountResourceHeaders,type AccountConfig,
} from '../studio/accountProtocol'

const issuer='https://test.kejicode.cn'
const config:AccountConfig={issuer,clientId:STUDIO_OAUTH_CLIENT,redirectUri:STUDIO_OAUTH_CALLBACK,scopes:['profile','balance:read','usage:read']}
const callbackHost='127.0.0.1:48151',callbackPath='/oauth/callback'
const loginTimeout=180_000,requestTimeout=15_000,maxJsonBytes=128*1024
export const studioAccountRoutes={
  capability:'/api/paipiange.studio.account.capability',
  start:'/api/paipiange.studio.account.start',
  profile:'/api/paipiange.studio.account.profile',
  logout:'/api/paipiange.studio.account.logout',
} as const

type NativeHandler=(req:IncomingMessage,res:ServerResponse)=>void|Promise<void>
export type StudioAccountHostOptions={
  register:(path:string,handler:NativeHandler)=>()=>void
  /** An explicitly configured and verified local Harness UI origin; never infer from incoming headers. */
  localOrigin?:string
  /** Must use the already-bound native connection/session trust check. Missing check disables all routes. */
  isAuthorizedLocalClient?:(req:IncomingMessage)=>boolean
}
type AccountSummary={
  signedIn:true;name:string;balance:string|null;currency:string;billingMode:'wallet'|'subscription';
  requests:number|null;appActualCost:string|null;expiresAt:number;
  subscription?:{startsAt:string;expiresAt:string;dailyLimit:string|null;weeklyLimit:string|null;monthlyLimit:string|null}
}
type Flow={
  id:string;state:string;verifier:string;expiresAt:number;phase:'waiting'|'exchanging'|'ready'|'failed';
  controller:AbortController;server?:Server;timeout?:ReturnType<typeof setTimeout>;token?:string;
  profile?:AccountSummary;reading?:Promise<AccountSummary>;readAt?:number
}
const random=()=>randomBytes(32).toString('base64url')
const loopback=(address:string|undefined)=>address==='127.0.0.1'||address==='::1'||address==='::ffff:127.0.0.1'
const opaque=(x:unknown):x is string=>typeof x==='string'&&/^[A-Za-z0-9_-]{43}$/.test(x)
const equal=(a:unknown,b:string)=>opaque(a)&&opaque(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b))
const noSession=()=>({signedIn:false,pending:false})
function localOrigin(value:unknown):URL|undefined{
  if(typeof value!=='string')return
  try{
    const u=new URL(value)
    if(u.origin!==value||!['http:','https:'].includes(u.protocol)||!['127.0.0.1','[::1]','localhost'].includes(u.hostname)||u.username||u.password||!u.port)return
    return u
  }catch{return}
}
/** Authorization and actual socket information are required in addition to the configured origin. */
export function isLocalAccountRequest(req:IncomingMessage,expected:URL|undefined,trust:StudioAccountHostOptions['isAuthorizedLocalClient']):boolean{
  if(!expected||!trust||req.method!=='POST'||!loopback(req.socket.remoteAddress)||!loopback(req.socket.localAddress)||
      req.socket.localPort!==Number(expected.port)||req.headers.host!==expected.host||req.headers.origin!==expected.origin||
      req.headers['sec-fetch-site']!=='same-origin'||typeof req.headers['content-type']!=='string'||
      !/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']))return false
  if(Object.keys(req.headers).some(k=>k==='forwarded'||k==='x-real-ip'||k.startsWith('x-forwarded-')))return false
  try{return trust(req)===true}catch{return false}
}
function json(res:ServerResponse,status:number,body:unknown){
  if(res.destroyed||res.writableEnded)return
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'})
  res.end(JSON.stringify(body))
}
async function smallBody(req:IncomingMessage):Promise<Record<string,unknown>>{
  let size=0;const chunks:Buffer[]=[]
  for await(const chunk of req){const value=Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk);size+=value.length;if(size>1024)throw Error('request too large');chunks.push(value)}
  const value:unknown=JSON.parse(Buffer.concat(chunks).toString('utf8')||'{}')
  if(!value||typeof value!=='object'||Array.isArray(value))throw Error('invalid request')
  return value as Record<string,unknown>
}
function completion(res:ServerResponse,ok:boolean){
  const title=ok?'已收到授权结果':'未完成授权'
  res.writeHead(ok?200:400,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; base-uri 'none'; frame-ancestors 'none'",'X-Content-Type-Options':'nosniff','Connection':'close'})
  res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>'+title+'</title><body><h1>'+title+'</h1><p>请关闭此页面，返回工作台查看结果。</p></body></html>')
}
async function boundedJson(response:Response):Promise<unknown>{
  if(!response.body||!/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type')||''))throw Error('测试站响应格式无效')
  const reader=response.body.getReader(),chunks:Buffer[]=[];let size=0
  try{
    for(;;){const next=await reader.read();if(next.done)break;size+=next.value.byteLength;if(size>maxJsonBytes){await reader.cancel();throw Error('响应过大')}chunks.push(Buffer.from(next.value))}
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  }finally{reader.releaseLock()}
}
async function request(path:'token'|'revoke'|'me'|'usage',form?:URLSearchParams,token?:string,signal?:AbortSignal):Promise<unknown>{
  const headers:Record<string,string>={Accept:'application/json'}
  if(form)headers['Content-Type']='application/x-www-form-urlencoded'
  if(token)Object.assign(headers,accountResourceHeaders(token))
  const timeout=AbortSignal.timeout(requestTimeout)
  const response=await fetch(issuer+'/api/v1/app-oauth/'+path,{method:form?'POST':'GET',headers,body:form,redirect:'error',cache:'no-store',
    signal:signal?AbortSignal.any([timeout,signal]):timeout})
  if(!response.ok)throw Object.assign(Error('测试站账户服务 HTTP '+response.status),{status:response.status})
  return path==='revoke'?undefined:boundedJson(response)
}
const limit=(value:string|number|null):string|null=>value===null?null:String(value)
async function loadSummary(flow:Flow):Promise<AccountSummary>{
  if(!flow.token||flow.controller.signal.aborted||Date.now()>=flow.expiresAt)throw Error('账户授权已失效')
  const [rawMe,rawUsage]=await Promise.all([request('me',undefined,flow.token,flow.controller.signal),request('usage',undefined,flow.token,flow.controller.signal)])
  const me=parseAccountIdentity(rawMe,config),usage=parseAccountUsage(rawUsage)
  if(usage.currency!=='USD'||usage.balance===undefined||(usage.billingMode==='wallet'&&usage.balance===null))throw Error('余额格式不符合约定')
  const sub=usage.subscription
  return {signedIn:true,name:me.name.slice(0,120)||'已授权账户',balance:usage.balance,currency:usage.currency,billingMode:usage.billingMode,
    requests:usage.requests??null,appActualCost:usage.appActualCost??null,expiresAt:flow.expiresAt,
    ...(sub?{subscription:{startsAt:sub.startsAt,expiresAt:sub.expiresAt,dailyLimit:limit(sub.dailyLimit),weeklyLimit:limit(sub.weeklyLimit),monthlyLimit:limit(sub.monthlyLimit)}}:{})}
}
function closeServer(flow:Flow){
  if(flow.server){flow.server.close();flow.server.closeIdleConnections?.();flow.server=undefined}
}
function clearFlow(flow:Flow){
  flow.controller.abort();clearTimeout(flow.timeout);closeServer(flow);flow.token=undefined;flow.profile=undefined;flow.verifier='';flow.state=''
}
/**
 * Owns exactly one ephemeral browser login. The opaque flow handle belongs to the
 * trusted initiating renderer, never represents an OAuth credential, and is
 * required for polling/logout so a second renderer cannot see that account.
 * The host does not launch an executable or arbitrary URL. A renderer can open
 * the returned fixed test-site authorize link after a separate explicit click.
 */
export function registerStudioAccountHost(options:StudioAccountHostOptions):()=>void{
  const expected=localOrigin(options.localOrigin);let flow:Flow|undefined,disposed=false
  const enabled=!!expected&&!!options.isAuthorizedLocalClient
  function remove(current:Flow){
    clearFlow(current);if(flow===current)flow=undefined
  }
  function fail(current:Flow){
    if(current.controller.signal.aborted||flow!==current)return
    current.phase='failed';current.token=undefined;current.profile=undefined;current.verifier='';current.state=''
    clearTimeout(current.timeout);current.expiresAt=Date.now()+30_000
    current.timeout=setTimeout(()=>{if(flow===current)remove(current)},30_000)
  }
  async function exchange(current:Flow,code:string,verifier:string){
    try{
      const raw=await request('token',buildCodeForm(config,code,verifier),undefined,current.controller.signal)
      if(disposed||flow!==current||current.controller.signal.aborted)return
      const tokens=parseAccountTokens(raw,config.scopes)
      if(tokens.scopes.length!==config.scopes.length||tokens.refreshToken)throw Error('未收到预期的只读授权')
      current.token=tokens.accessToken;current.expiresAt=Date.now()+tokens.expiresIn*1000
      current.profile=await loadSummary(current)
      if(disposed||flow!==current||current.controller.signal.aborted)return
      current.phase='ready';current.readAt=Date.now()
      clearTimeout(current.timeout);current.timeout=setTimeout(()=>remove(current),Math.max(0,current.expiresAt-Date.now()))
    }catch{fail(current)}
  }
  async function begin():Promise<{flowId:string;authorizationUrl:string;pending:true;expiresAt:number}>{
    if(flow&&Date.now()>=flow.expiresAt)remove(flow)
    if(flow)throw Error('已有本地授权，先完成或退出')
    const current:Flow={id:random(),state:random(),verifier:random(),expiresAt:Date.now()+loginTimeout,phase:'waiting',controller:new AbortController()}
    flow=current
    try{
      await new Promise<void>((resolve,reject)=>{
        const server=createServer({maxHeaderSize:8192},(req,res)=>{
          if(!loopback(req.socket.remoteAddress)||!loopback(req.socket.localAddress)||req.headers.host!==callbackHost||
             req.method!=='GET'||typeof req.url!=='string'||!req.url.startsWith('/')||req.url.startsWith('//')||req.url.length>4096){completion(res,false);return}
          let url:URL
          try{url=new URL(req.url,STUDIO_OAUTH_CALLBACK)}catch{completion(res,false);return}
          if(url.origin!=='http://'+callbackHost){completion(res,false);return}
          if(url.pathname==='/oauth/complete'&&current.phase!=='waiting'&&!url.search){completion(res,true);closeServer(current);return}
          if(url.pathname!==callbackPath||current.phase!=='waiting'||current.controller.signal.aborted||flow!==current||Date.now()>=current.expiresAt||
             url.searchParams.getAll('state').length!==1||!equal(url.searchParams.get('state'),current.state)){completion(res,false);return}
          let code:string
          try{code=validateAccountCallback(config,url.href,current.state)}catch{completion(res,false);closeServer(current);fail(current);return}
          const verifier=current.verifier
          current.phase='exchanging';current.state='';current.verifier=''
          // Strip the short-lived authorization code from the browser URL with a
          // fixed local redirect; never reflect it into a result page or logger.
          res.writeHead(303,{Location:'http://'+callbackHost+'/oauth/complete','Cache-Control':'no-store','Referrer-Policy':'no-referrer','Connection':'close'})
          res.end()
          const fallback=setTimeout(()=>closeServer(current),2500);fallback.unref()
          void exchange(current,code,verifier)
        })
        current.server=server;server.headersTimeout=5000;server.requestTimeout=10_000
        server.once('error',()=>reject(Error('本地 OAuth 回调端口不可用')))
        server.listen(48151,'127.0.0.1',resolve)
      })
      if(disposed||flow!==current||current.controller.signal.aborted)throw Error('本地授权已经取消')
      current.timeout=setTimeout(()=>remove(current),loginTimeout)
      return {flowId:current.id,authorizationUrl:buildAuthorizeUrl(config,current.state,createHash('sha256').update(current.verifier).digest('base64url')),pending:true,expiresAt:current.expiresAt}
    }catch(e){remove(current);throw e}
  }
  const selected=(id:unknown)=>flow&&equal(id,flow.id)?flow:undefined
  async function poll(id:unknown){
    const current=selected(id)
    if(!current)return noSession()
    if(Date.now()>=current.expiresAt){remove(current);return noSession()}
    if(current.phase==='waiting'||current.phase==='exchanging')return {signedIn:false,pending:true}
    if(current.phase==='failed'){remove(current);return {...noSession(),failed:true}}
    if(current.profile&&Date.now()-(current.readAt??0)<1500)return current.profile
    try{
      if(!current.reading)current.reading=loadSummary(current).finally(()=>{current.reading=undefined})
      const summary=await current.reading
      if(flow!==current||current.controller.signal.aborted)return noSession()
      current.profile=summary;current.readAt=Date.now();return summary
    }catch(e){if((e as {status?:number})?.status===401)remove(current);return {...noSession(),failed:true}}
  }
  async function logout(id:unknown){
    const current=selected(id)
    if(!current)return {...noSession(),remoteRevoked:false}
    const token=current.token;remove(current)
    if(!token)return {...noSession(),remoteRevoked:false}
    try{await request('revoke',buildRevokeForm(config,token));return {...noSession(),remoteRevoked:true}}
    catch{return {...noSession(),remoteRevoked:false}}
  }
  const handlers:(readonly [string,'capability'|'start'|'profile'|'logout'])[]=[
    [studioAccountRoutes.capability,'capability'],[studioAccountRoutes.start,'start'],[studioAccountRoutes.profile,'profile'],[studioAccountRoutes.logout,'logout']]
  const disposers:Array<()=>void>=[];try{for(const [path,operation] of handlers)disposers.push(options.register(path,async(req,res)=>{
    if(disposed||!enabled){json(res,403,{error:'未配置经验证的本地 Harness 客户端，账户功能未开启'});return}
    if(!isLocalAccountRequest(req,expected,options.isAuthorizedLocalClient)){json(res,403,{error:'本地账户请求来源未通过验证'});return}
    let body:Record<string,unknown>
    try{body=await smallBody(req)}catch{json(res,400,{error:'请求参数格式无效'});return}
    if(operation==='capability'){
      if(Object.keys(body).length){json(res,400,{error:'请求参数格式无效'});return}
      json(res,200,{available:true});return
    }
    if(operation==='start'){
      if(Object.keys(body).length){json(res,400,{error:'请求参数格式无效'});return}
      try{json(res,200,await begin())}catch{json(res,409,{error:'无法启动本地授权，请检查端口或现有授权'})}
      return
    }
    if(Object.keys(body).length!==1||!opaque(body.flowId)){json(res,400,{error:'授权会话参数无效'});return}
    json(res,200,operation==='profile'?await poll(body.flowId):await logout(body.flowId))
  }))}catch(e){disposed=true;if(flow)remove(flow);for(const dispose of disposers.reverse())try{dispose()}catch{};throw e}
  return ()=>{if(disposed)return;disposed=true;if(flow)remove(flow);for(const dispose of disposers)dispose()}
}

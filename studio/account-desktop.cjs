'use strict'
// Public desktop OAuth client. No embedded secret, persistent token, external redirect,
// arbitrary issuer or model invocation. The only enabled environment is the test site.
const http=require('node:http')
const {randomBytes,createHash,timingSafeEqual}=require('node:crypto')
const B='https://test.kejicode.cn'
const CLIENT='gongzuotai'
const REDIRECT='http://127.0.0.1:48151/oauth/callback'
const CALLBACK_PATH='/oauth/callback'
const CALLBACK_HOST='127.0.0.1:48151'
const SCOPES=['profile','balance:read','usage:read']
const LOGIN_TIMEOUT=180000,REQUEST_TIMEOUT=15000,MAX_JSON_BYTES=128*1024
const CHANNELS=['studio:account-login','studio:account-profile','studio:account-logout']
const tokenText=t=>typeof t==='string'&&/^aat\.[A-Za-z0-9_-]{43}$/.test(t)
const boundedText=(s,max=120)=>typeof s==='string'?s.replace(/[\u0000-\u001f\u007f]/g,'').slice(0,max):''
const isDecimal=x=>typeof x==='string'&&/^-?(?:0|[1-9]\d{0,14})(?:\.\d{1,18})?$/.test(x)
const decimal=x=>isDecimal(x)?x:null
const count=x=>Number.isSafeInteger(x)&&x>=0?x:null
const safeDate=x=>typeof x==='string'&&x.length<=40&&Number.isFinite(Date.parse(x))?x:null
const noSession=()=>({signedIn:false})
const equal=(a,b)=>typeof a==='string'&&/^[A-Za-z0-9_-]{43}$/.test(a)&&typeof b==='string'&&a.length===b.length&&timingSafeEqual(Buffer.from(a),Buffer.from(b))
function publicProfile(me,usage,expiresAt){
  if(!me||me.issuer!==B||me.client_id!==CLIENT||me.status!=='active'||typeof me.sub!=='string'||!me.sub)throw Error('OAuth 账户身份校验失败')
  if(!usage||!['wallet','subscription'].includes(usage.billing_mode)||usage.currency!=='USD')throw Error('余额信息格式不符合接口约定')
  const billingMode=usage.billing_mode
  if(billingMode==='wallet'&&!isDecimal(usage.balance))throw Error('余额信息格式不符合接口约定')
  if(billingMode==='subscription'&&usage.balance!==null)throw Error('订阅余额信息格式不符合接口约定')
  const s=usage.subscription
  const subscription=billingMode==='subscription'&&s&&typeof s==='object'?{
    startsAt:safeDate(s.starts_at),expiresAt:safeDate(s.expires_at),
    dailyLimit:decimal(s.daily_limit),weeklyLimit:decimal(s.weekly_limit),monthlyLimit:decimal(s.monthly_limit)
  }:undefined
  return {signedIn:true,name:boundedText(me.name)||'已授权账户',balance:billingMode==='wallet'?usage.balance:null,
    currency:usage.currency,billingMode,requests:count(usage.requests),appActualCost:decimal(usage.app_actual_cost),
    expiresAt,...(subscription?{subscription}:{})}
}
async function boundedJson(response){
  if(!response.body)throw Error('OAuth 服务未返回内容')
  if(!/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type')||''))throw Error('OAuth 服务返回格式异常')
  const stream=response.body.getReader(),chunks=[];let length=0
  try{
    for(;;){
      const next=await stream.read()
      if(next.done)break
      length+=next.value.byteLength
      if(length>MAX_JSON_BYTES){await stream.cancel();throw Error('OAuth 服务返回数据过大')}
      chunks.push(Buffer.from(next.value))
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch(e){throw Error('OAuth 服务返回格式异常')} finally{stream.releaseLock()}
}
function securePage(res,status,success){
  const title=success?'已收到授权结果':'未完成授权'
  res.writeHead(status,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer',
    'Content-Security-Policy':"default-src 'none'; base-uri 'none'; frame-ancestors 'none'",'X-Content-Type-Options':'nosniff','Connection':'close'})
  res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>'+title+'</title><body><h1>'+title+'</h1><p>请关闭此页面，回到 Kejicode Studio 查看状态。</p></body></html>')
}
function callback(access,openExternal){
  const {state,verifier,signal}=access
  return new Promise((resolve,reject)=>{
    let done=false,timer
    const cleanup=()=>{
      clearTimeout(timer);signal.removeEventListener('abort',abort)
      server.close();server.closeIdleConnections?.()
    }
    const finish=(error,value)=>{
      if(done)return
      done=true;cleanup()
      if(error)reject(error);else resolve(value)
    }
    const abort=()=>finish(Error('授权已取消'))
    const server=http.createServer({maxHeaderSize:8192},(req,res)=>{
      if(done){securePage(res,410,false);return}
      if(req.method!=='GET'||req.headers.host!==CALLBACK_HOST||typeof req.url!=='string'||!req.url.startsWith('/')||req.url.startsWith('//')||req.url.length>4096){securePage(res,400,false);return}
      let u
      try{u=new URL(req.url,REDIRECT)}catch{securePage(res,400,false);return}
      if(u.origin!=='http://'+CALLBACK_HOST||u.pathname!==CALLBACK_PATH){securePage(res,404,false);return}
      const states=u.searchParams.getAll('state'),codes=u.searchParams.getAll('code'),errors=u.searchParams.getAll('error')
      if(u.hash||[...u.searchParams.keys()].some(k=>!['code','state','error'].includes(k))){securePage(res,400,false);return}
      if(states.length!==1||!equal(states[0],state)){securePage(res,400,false);return}
      if(errors.length===1&&!codes.length){securePage(res,200,false);finish(Error('用户未完成授权'));return}
      if(errors.length!==0||codes.length!==1||!/^[A-Za-z0-9._~-]{1,512}$/.test(codes[0])){securePage(res,400,false);finish(Error('授权回调格式异常'));return}
      securePage(res,200,true);finish(null,codes[0])
    })
    server.headersTimeout=5000;server.requestTimeout=10000
    server.on('error',()=>finish(Error('无法启动本地授权回调端口 48151，请确认未被占用')))
    if(signal.aborted){abort();return}
    signal.addEventListener('abort',abort,{once:true})
    timer=setTimeout(()=>finish(Error('授权等待超时，请重试')),LOGIN_TIMEOUT)
    server.listen(48151,'127.0.0.1',()=>{
      if(done||signal.aborted)return
      const query=new URLSearchParams({response_type:'code',client_id:CLIENT,redirect_uri:REDIRECT,
        state,scope:SCOPES.join(' '),code_challenge_method:'S256',code_challenge:createHash('sha256').update(verifier).digest('base64url')})
      Promise.resolve().then(()=>openExternal(B+'/app-oauth/authorize?'+query.toString())).catch(()=>finish(Error('无法打开系统浏览器')))
    })
  })
}
function registerAccountIpc({ipcMain,win,origin,shell}){
  if(typeof origin!=='string'||!origin.startsWith('file:'))throw Error('Invalid native renderer origin')
  let session=null,flow=null,disposed=false
  const exactRenderer=(event)=>{
    if(disposed||event.sender!==win.webContents||event.senderFrame!==win.webContents.mainFrame||event.senderFrame.url!==origin)throw Error('无效请求来源')
  }
  async function request(path,{method='GET',form,token,signal}={}){
    if(!['/api/v1/app-oauth/token','/api/v1/app-oauth/revoke','/api/v1/app-oauth/me','/api/v1/app-oauth/usage'].includes(path))throw Error('Unexpected OAuth path')
    const headers={Accept:'application/json'}
    if(form)headers['Content-Type']='application/x-www-form-urlencoded'
    if(token)headers.Authorization='Bearer '+token
    const timeout=AbortSignal.timeout(REQUEST_TIMEOUT)
    let res
    try{
      res=await fetch(B+path,{method,headers,body:form?new URLSearchParams(form):undefined,redirect:'error',
        cache:'no-store',signal:signal?AbortSignal.any([signal,timeout]):timeout})
    }catch{throw Error('测试站账户服务连接失败或超时')}
    if(!res.ok){
      const err=Error('测试站账户服务 HTTP '+res.status);err.status=res.status;throw err
    }
    if(path.endsWith('/revoke'))return
    return boundedJson(res)
  }
  async function profile(current){
    if(!current||current!==session||Date.now()>=current.expiresAt){
      if(current===session)session=null
      return noSession()
    }
    try{
      const [me,usage]=await Promise.all([
        request('/api/v1/app-oauth/me',{token:current.token}),
        request('/api/v1/app-oauth/usage',{token:current.token})
      ])
      if(current!==session||disposed)return noSession()
      if(me?.code!==0||usage?.code!==0)throw Error('测试站账户数据不可用')
      return publicProfile(me.data,usage.data,current.expiresAt)
    }catch(err){if(err?.status===401&&current===session)session=null;throw err}
  }
  async function login(){
    if(flow)throw Error('已有登录授权正在进行，请先取消或完成')
    if(session&&Date.now()<session.expiresAt)return profile(session)
    session=null
    const controller=new AbortController()
    const attempt={controller}
    flow=attempt
    try{
      const state=randomBytes(32).toString('base64url'),verifier=randomBytes(32).toString('base64url')
      const code=await callback({state,verifier,signal:controller.signal},url=>shell.openExternal(url))
      if(controller.signal.aborted||disposed||flow!==attempt)throw Error('授权已取消')
      const t=await request('/api/v1/app-oauth/token',{method:'POST',form:{client_id:CLIENT,grant_type:'authorization_code',
        code,redirect_uri:REDIRECT,code_verifier:verifier},signal:controller.signal})
      if(controller.signal.aborted||disposed||flow!==attempt)throw Error('授权已取消')
      if(!t||!tokenText(t.access_token)||String(t.token_type).toLowerCase()!=='bearer'||!Number.isFinite(t.expires_in)||t.expires_in<=0||t.expires_in>3600)throw Error('测试站 OAuth 令牌格式异常')
      const granted=new Set(typeof t.scope==='string'?t.scope.split(/\s+/).filter(Boolean):[])
      if(granted.size!==SCOPES.length||!SCOPES.every(s=>granted.has(s)))throw Error('测试站未返回预期的只读账户权限')
      const current={token:t.access_token,expiresAt:Date.now()+Math.floor(t.expires_in*1000)}
      session=current
      try{return await profile(current)}catch(err){if(session===current)session=null;throw err}
    }finally{if(flow===attempt)flow=null}
  }
  async function logout(){
    if(flow){flow.controller.abort();flow=null}
    const prior=session;session=null
    if(!prior)return {...noSession(),remoteRevoked:false}
    try{
      await request('/api/v1/app-oauth/revoke',{method:'POST',form:{client_id:CLIENT,token:prior.token}})
      return {...noSession(),remoteRevoked:true}
    }catch{return {...noSession(),remoteRevoked:false}}
  }
  ipcMain.handle(CHANNELS[0],event=>{exactRenderer(event);return login()})
  ipcMain.handle(CHANNELS[1],event=>{exactRenderer(event);return profile(session)})
  ipcMain.handle(CHANNELS[2],event=>{exactRenderer(event);return logout()})
  const dispose=()=>{
    if(disposed)return
    disposed=true;if(flow){flow.controller.abort();flow=null}session=null
    for(const name of CHANNELS)ipcMain.removeHandler(name)
  }
  win.once?.('closed',dispose)
  return dispose
}
module.exports={registerAccountIpc}

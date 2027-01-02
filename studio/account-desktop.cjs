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
const LEVELS={profile:SCOPES,catalog:[...SCOPES,'models:read'],specs:[...SCOPES,'models:read','media:read'],quote:[...SCOPES,'models:read','media:read','media:quote'],tasks:[...SCOPES,'models:read','media:read','media:tasks:read']}
const BASE='/api/v1/app-oauth/',MODELS='/v1/models'
const operationID=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(x)
const taskID=x=>typeof x==='string'&&/^video_proxy_[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}$/.test(x)
const taskStates=['reserved','sending','review','submitted','capture','refund','settled','refunded']
const groupId=x=>Number.isSafeInteger(x)&&x>0
const modelId=x=>typeof x==='string'&&x.length>0&&x.length<=256&&!/[\x00-\x1f\x7f]/.test(x)&&x.trim()===x
const check=(ok,msg='站点目录数据不符合约定')=>{if(!ok)throw Error(msg)}
const unwrap=o=>{check(o?.code===0&&o.data&&typeof o.data==='object');return o.data}
function catalogView(){
 return {generation:0,groups:new Set(),models:new Map(),specs:new Map(),canRead:false,canQuote:false,canTasks:false,taskInFlight:false,lastTaskAt:0}
}
async function catalogQuery(q,current,request,live){
 check(q&&typeof q==='object'&&!Array.isArray(q),'无效的目录请求')
 const keys={groups:['kind'],models:['kind','groupId'],spec:['kind','groupId','model'],quote:['kind','groupId','model','seconds','resolution'],task:['kind','groupId','operationId']}
 check(Object.hasOwn(keys,q.kind)&&Object.keys(q).length===keys[q.kind].length&&keys[q.kind].every(k=>Object.hasOwn(q,k)),'不支持的目录操作')
 check(current&&live()&&current.level!=='profile','请先明确授权模型目录')
 const c=current.catalog,gen=++c.generation
 const read=async(path,group,params)=>{
   const o=await request(path,{token:current.token,group,params})
   check(live()&&gen===c.generation,'会话或目录选择已改变，请重新查询')
   return o
 }
 if(q.kind==='groups'){
   c.groups.clear();c.models.clear();c.specs.clear();c.canRead=false;c.canQuote=false;c.canTasks=false
   const d=unwrap(await read(BASE+'groups'))
   check(d.model_catalog_path===MODELS&&d.group_header==='X-KejiCode-Group'&&Array.isArray(d.groups)&&d.groups.length<=1000)
   const ids=new Set(),groups=d.groups.map(g=>{
     check(groupId(g?.id)&&!ids.has(g.id)&&typeof g.name==='string');ids.add(g.id)
     return {id:g.id,name:boundedText(g.name)||String(g.id),default:g.default===true,protocol:boundedText(g.protocol,80),billingMode:boundedText(g.billing_mode,60)}
   })
   c.groups=ids;c.canRead=['specs','quote','tasks'].includes(current.level)&&d.media_read===true&&d.media_spec_path===BASE+'media-specs'
   c.canQuote=c.canRead&&current.level==='quote'&&d.media_quote===true&&d.media_quote_path===BASE+'media-quote'
   c.canTasks=c.canRead&&current.level==='tasks'&&d.media_tasks===true&&d.media_task_path===BASE+'media-task'
   return {groups,canRead:c.canRead,canQuote:c.canQuote,canTasks:c.canTasks}
 }
 check(groupId(q.groupId)&&c.groups.has(q.groupId),'请先选择已授权分组')
 if(q.kind==='task'){
   check(current.level==='tasks'&&c.canTasks,'当前绑定未开放任务回执，请在原站点核对')
   check(operationID(q.operationId),'仅接受以前创建时的规范小写 UUIDv4 操作号')
   check(!c.taskInFlight&&Date.now()-c.lastTaskAt>=1000,'每秒最多手动查询一次回执，请稍后')
   c.taskInFlight=true;c.lastTaskAt=Date.now()
   try{
     const d=unwrap(await read(BASE+'media-task',q.groupId,{operation_id:q.operationId}))
     check(d.operation_id===q.operationId&&taskID(d.task_id)&&d.model==='doubao-seedance-2.0-fast'&&d.seconds===15&&d.resolution==='720p'&&
       typeof d.precharged_amount==='string'&&/^(?:0|[1-9]\d{0,11})\.\d{8}$/.test(d.precharged_amount)&&
       taskStates.includes(d.state)&&typeof d.status==='string'&&/^[a-z][a-z0-9_-]{0,39}$/.test(d.status)&&safeDate(d.created_at)&&d.automatic_retry===false,
       '站点任务回执数据不符合约定')
     // Only original local accounting/state fields. Never send prompt, content,
     // provider identifiers, purchase cost, output URLs or unknown fields.
     return {operationId:d.operation_id,taskId:d.task_id,model:d.model,seconds:d.seconds,resolution:d.resolution,
       prechargedAmount:d.precharged_amount,state:d.state,status:d.status,createdAt:d.created_at,automaticRetry:false}
   }finally{c.taskInFlight=false}
 }
 if(q.kind==='models'){
   c.models.delete(q.groupId);c.specs.clear()
   const d=await read(MODELS,q.groupId)
   check(d?.object==='list'&&Array.isArray(d.data)&&d.data.length<=5000)
   const ids=new Set();for(const m of d.data){check(modelId(m?.id)&&!ids.has(m.id));ids.add(m.id)}
   c.models.set(q.groupId,ids);return {models:[...ids]}
 }
 check(modelId(q.model)&&c.models.get(q.groupId)?.has(q.model),'请选择本组实际返回的模型')
 check(c.canRead,'当前授权没有媒体规格权限')
 const key=JSON.stringify([q.groupId,q.model]),params={model:q.model}
 if(q.kind==='spec'){
   c.specs.delete(key)
   const d=unwrap(await read(BASE+'media-specs',q.groupId,params))
   check(d.group_id===q.groupId&&d.model===q.model&&d.media_type==='video'&&d.pricing_unit==='per_clip'&&d.submission_authorized===false&&
     [d.min_seconds,d.max_seconds,d.step_seconds].every(x=>Number.isSafeInteger(x)&&x>0&&x<=86400)&&d.min_seconds<=d.max_seconds&&
     typeof d.explicit_resolution_required==='boolean'&&['720p','1080p'].includes(d.resolution))
   const v={minSeconds:d.min_seconds,maxSeconds:d.max_seconds,stepSeconds:d.step_seconds,resolution:d.resolution,explicitResolution:d.explicit_resolution_required}
   c.specs.set(key,v);return v
 }
 check(c.canQuote,'当前授权没有报价权限')
 const s=c.specs.get(key);check(s&&Number.isSafeInteger(q.seconds)&&q.seconds>=s.minSeconds&&q.seconds<=s.maxSeconds&&(q.seconds-s.minSeconds)%s.stepSeconds===0&&q.resolution===s.resolution,'请先按当前模型规格选择参数')
 const d=unwrap(await read(BASE+'media-quote',q.groupId,{...params,seconds:String(q.seconds),resolution:q.resolution}))
 check(d.group_id===q.groupId&&d.model===q.model&&d.seconds===q.seconds&&d.resolution===q.resolution&&d.pricing_unit==='per_clip'&&
   typeof d.amount==='string'&&/^(?:0|[1-9][0-9]{0,14})\.[0-9]{8}$/.test(d.amount)&&/[1-9]/.test(d.amount)&&d.currency==='USD'&&
   safeDate(d.quoted_at)&&d.snapshot_only===true&&d.requires_confirmation===true&&d.submission_authorized===false)
 return {amount:d.amount,currency:'USD',quotedAt:d.quoted_at}
}
const LOGIN_TIMEOUT=180000,REQUEST_TIMEOUT=15000,MAX_JSON_BYTES=128*1024
const CHANNELS=['studio:account-login','studio:account-profile','studio:account-logout','studio:account-catalog']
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
        state,scope:access.scopes.join(' '),code_challenge_method:'S256',code_challenge:createHash('sha256').update(verifier).digest('base64url')})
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
  async function request(path,{method='GET',form,token,signal,group,params}={}){
    if(!['/api/v1/app-oauth/token','/api/v1/app-oauth/revoke','/api/v1/app-oauth/me','/api/v1/app-oauth/usage',BASE+'groups',MODELS,BASE+'media-specs',BASE+'media-quote',BASE+'media-task'].includes(path))throw Error('Unexpected OAuth path')
    const headers={Accept:'application/json'}
    if(group!==undefined){check(groupId(group));headers['X-KejiCode-Group']=String(group)}
    if(form)headers['Content-Type']='application/x-www-form-urlencoded'
    if(token)headers.Authorization='Bearer '+token
    const timeout=AbortSignal.timeout(REQUEST_TIMEOUT)
    let res
    try{
      res=await fetch(B+path+(params?'?'+new URLSearchParams(params):''),{method,headers,body:form?new URLSearchParams(form):undefined,redirect:'error',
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
      return {...publicProfile(me.data,usage.data,current.expiresAt),catalogAccess:current.level}
    }catch(err){if(err?.status===401&&current===session)session=null;throw err}
  }
  async function login(level="profile"){
    check(typeof level==='string'&&Object.hasOwn(LEVELS,level),'不支持的授权范围');const scopes=LEVELS[level]
    if(flow)throw Error('已有登录授权正在进行，请先取消或完成')
    if(session&&Date.now()<session.expiresAt){check(session.level===level,'更改授权范围需先退出并重新同意');return profile(session)}
    session=null
    const controller=new AbortController()
    const attempt={controller}
    flow=attempt
    try{
      const state=randomBytes(32).toString('base64url'),verifier=randomBytes(32).toString('base64url')
      const code=await callback({state,verifier,scopes,signal:controller.signal},url=>shell.openExternal(url))
      if(controller.signal.aborted||disposed||flow!==attempt)throw Error('授权已取消')
      const t=await request('/api/v1/app-oauth/token',{method:'POST',form:{client_id:CLIENT,grant_type:'authorization_code',
        code,redirect_uri:REDIRECT,code_verifier:verifier},signal:controller.signal})
      if(controller.signal.aborted||disposed||flow!==attempt)throw Error('授权已取消')
      if(!t||!tokenText(t.access_token)||String(t.token_type).toLowerCase()!=='bearer'||!Number.isFinite(t.expires_in)||t.expires_in<=0||t.expires_in>3600)throw Error('测试站 OAuth 令牌格式异常')
      const granted=new Set(typeof t.scope==='string'?t.scope.split(/\s+/).filter(Boolean):[])
      if(granted.size!==scopes.length||!scopes.every(s=>granted.has(s)))throw Error('测试站未返回预期的只读账户权限')
      const current={level,catalog:catalogView(),token:t.access_token,expiresAt:Date.now()+Math.floor(t.expires_in*1000)}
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
  ipcMain.handle(CHANNELS[0],(event,level)=>{exactRenderer(event);return login(level)})
  ipcMain.handle(CHANNELS[1],event=>{exactRenderer(event);return profile(session)})
  ipcMain.handle(CHANNELS[2],event=>{exactRenderer(event);return logout()})
  ipcMain.handle(CHANNELS[3],async(event,q)=>{
    exactRenderer(event);const current=session
    try{return await catalogQuery(q,current,request,()=>!!current&&session===current&&!disposed&&Date.now()<current.expiresAt)}
    catch(e){if(e?.status===401&&session===current)session=null;throw e}
  })
  const dispose=()=>{
    if(disposed)return
    disposed=true;if(flow){flow.controller.abort();flow=null}session=null
    for(const name of CHANNELS)ipcMain.removeHandler(name)
  }
  win.once?.('closed',dispose)
  return dispose
}
module.exports={registerAccountIpc}

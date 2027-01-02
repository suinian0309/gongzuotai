'use strict'
const {randomUUID}=require('node:crypto')
const {webSession:{canonicalOrigin,siteOf,bindingOf,sameSite,sameBinding,requestAllowed,bounded,send}}=require('./web-account-routes.cjs')
const ROOT='/studio/api/dialogue',MAX_BODY=96*1024,MAX_TURNS=24,MAX_TEXT=2500
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(v)
const plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)
const exact=(v,keys)=>plain(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k))
const validText=v=>typeof v==='string'&&v.length>0&&v.length<=MAX_TEXT&&v.trim()&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v)
class DialogueError extends Error{constructor(status,state){super(state);this.status=status;this.state=state}}
const reject=(n,s)=>{throw new DialogueError(n,s)}
function requestBody(req,signal){return new Promise((resolve,no)=>{
 const chunks=[];let bytes=0
 const clean=()=>{signal.removeEventListener('abort',cancel);req.off('data',take);req.off('end',end);req.off('error',error)}
 const bad=(n,s)=>{clean();req.resume();no(new DialogueError(n,s))}
 const cancel=()=>bad(408,'request-cancelled'),error=()=>bad(400,'invalid-request')
 const take=b=>{bytes+=b.length;if(bytes>MAX_BODY)return bad(413,'too-large');chunks.push(b)}
 const end=()=>{clean();try{resolve(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks))))}catch{no(new DialogueError(400,'invalid-request'))}}
 if(signal.aborted)return cancel();signal.addEventListener('abort',cancel,{once:true});req.on('data',take);req.once('end',end);req.once('error',error)
})}
function validate(raw){
 if(!exact(raw,['version','context','requestId','turns'])||raw.version!==1||!uuid(raw.context)||!uuid(raw.requestId)||!Array.isArray(raw.turns)||raw.turns.length<1||raw.turns.length>MAX_TURNS||raw.turns.length%2!==1)reject(400,'invalid-request')
 if(raw.turns.some((m,i)=>!exact(m,['role','text'])||m.role!==(i%2?'assistant':'user')||!validText(m.text)))reject(400,'invalid-request')
 if(raw.turns.reduce((sum,m)=>sum+m.text.length,0)>18000)reject(413,'too-large')
 return raw
}
// The adapter is a closed-over deterministic local rule, not an injectable provider
// endpoint. No API credentials, provider transport, bill or persistent server record.
function localSynthetic(turns){
 const current=turns.at(-1).text,first=turns[0].text,prior=turns.length>1?first:''
 const flatten=s=>s.replace(/[\r\n|｜]+/gu,' ').trim()
 const short=(s,n)=>Array.from(flatten(s)).slice(0,n).join('')
 const brief=short(current,600),base=short(first,300)
 return {text:['本机规则合成 · 第 '+((turns.length+1)/2)+' 轮','本轮输入：'+short(current,300),...(prior?['首轮需求仍可核对：'+base]:[]),'请核对事实、角色一致性、素材权利与交付目标，再完善下方草稿；本机规则不验证事实，不代表站内模型回复。'].join('\n'),
  creatorDraft:['本轮创作目标：'+brief,...(prior?['沿用首轮原要求，人工核对：'+base]:[]),'仅使用本人有权使用的内容；未知事实先标注待核实。'].join('\n'),
  directorScript:['画面：以用户确认的主体、场景建立开场；参考本轮要求「'+brief+'」。','画面：选一个实际可演示的动作或事实，保持场景与角色一致。','画面：核实结果和下一步，收束到同一创作主题。'].join('\n')}
}
function createWebDialogueRoutes({origin,sites=[],adapter,timeoutMs=10000}={}){
 const base=canonicalOrigin(origin,true)
 if(!base||!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>15000)throw Error('Invalid dialogue origin/timeout')
 const allow=sites.filter(s=>s.webDialogue?.registered===true&&s.webDialogue?.synthetic===true).map(s=>{const v=siteOf(s);if(v.environment!=='b-test')throw Error('Synthetic dialogue may only register in b-test');return v})
 const loopback=base.protocol==='http:'&&base.hostname==='127.0.0.1'&&!!base.port
 if(adapter&&(!loopback||!allow.length||!['resolveSession','isSessionCurrent','authorizeDialogue'].every(k=>typeof adapter[k]==='function')))throw Error('Synthetic dialogue requires explicit loopback b-test registration and grants')
 if(allow.some((s,i)=>allow.some((t,j)=>j<i&&sameSite(s,t))))throw Error('Duplicate synthetic site registration')
 const contexts=new Map(),active=new Map()
 const key=b=>JSON.stringify(b)
 const issue=b=>{
  const now=Date.now(),k=key(b);for(const [id,v] of contexts){if(v.until<=now)contexts.delete(id);else if(v.key===k)return {id,until:v.until}}
  if(contexts.size>=256)contexts.delete(contexts.keys().next().value)
  const id=randomUUID(),until=Math.min(now+300000,b.expiresAt);contexts.set(id,{key:k,until});return {id,until}
 }
 return async function(req,res){
  const reply=(n,state,extras={})=>send(res,n,{version:1,state,...extras})
  if(!requestAllowed(req,base))return reply(403,'forbidden')
  const status=req.url===ROOT+'/status',run=req.url===ROOT+'/reply'
  if(!status&&!run)return reply(404,'not-found')
  if(req.method!==(run?'POST':'GET'))return reply(405,'method-not-allowed')
  if(run&&(req.headers.origin!==base.origin||req.headers['content-type']!=='application/json'))return reply(403,'forbidden')
  if(status&&(req.headers['transfer-encoding']||req.headers['content-length']&&req.headers['content-length']!=='0'))return reply(400,'invalid-request')
  if(run&&Number(req.headers['content-length'])>MAX_BODY)return reply(413,'too-large')
  if(!adapter)return reply(501,'unavailable')
  const ctrl=new AbortController(),signal=ctrl.signal,close=()=>{if(!res.writableEnded)ctrl.abort()},timer=setTimeout(()=>ctrl.abort(),timeoutMs)
  let release
  req.once('aborted',close);res.once('close',close)
  try{
   const call=fn=>bounded(fn,signal),resolved=await call(()=>adapter.resolveSession(req,{signal}))
   if(resolved?.state==='expired'||resolved?.state==='signed-out')return reply(401,resolved.state)
   if(resolved?.state==='unavailable')return reply(501,'unavailable')
   if(resolved?.state!=='authenticated')return reply(403,'forbidden')
   const b=bindingOf(resolved.binding)
   if(b.environment!=='b-test'||!allow.some(s=>sameSite(s,b)))return reply(403,'forbidden')
   Object.freeze(b.scopes);Object.freeze(b.allowedGroupIds);Object.freeze(b)
   const live=async()=>{if(b.expiresAt<=Date.now())reject(401,'expired');if(await call(()=>adapter.isSessionCurrent(b,{signal}))!==true)reject(401,'signed-out');if(b.expiresAt<=Date.now()||signal.aborted)reject(401,'expired')}
   const grant=async()=>{await live();const g=await call(()=>adapter.authorizeDialogue(b,{signal}));if(!g||g.synthetic!==true||!sameBinding(b,bindingOf(g.binding)))reject(403,'forbidden');await live()}
   await grant()
   if(status){const c=issue(b);return reply(200,'ready',{kind:'synthetic-local',context:c.id,expiresAt:c.until})}
   const raw=validate(await requestBody(req,signal)),context=contexts.get(raw.context)
   if(!context||context.key!==key(b)||context.until<=Date.now())return reply(409,'context-changed')
   const account=JSON.stringify([b.environment,b.region,b.issuer,b.tenantId,b.clientId,b.subject]),now=Date.now()
   for(const [id,v] of active)if(!v.running&&v.at+1000<=now)active.delete(id)
   if(active.has(account)||active.size>=256)return reply(429,'rate-limited')
   const marker={running:true,at:now};active.set(account,marker);release=()=>{marker.running=false}
   await grant()
   if(context.until<=Date.now())return reply(409,'context-changed')
   const answer=localSynthetic(raw.turns)
   return reply(200,'ok',{kind:'synthetic-local',context:raw.context,requestId:raw.requestId,...answer})
  }catch(e){if(e instanceof DialogueError)return reply(e.status,e.state);return reply(signal.aborted?503:502,'service-error')}
  finally{release?.();clearTimeout(timer);req.off('aborted',close);res.off('close',close)}
 }
}
module.exports={DIALOGUE_PATH:ROOT,createWebDialogueRoutes}

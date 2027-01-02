// Dedicated catalog grant. The account cookie remains the sole first-party
// identity; this module never creates a user session or asks for generation scope.
'use strict'
const fs=require('node:fs'),path=require('node:path'),{DatabaseSync}=require('node:sqlite'),{randomBytes,createHash}=require('node:crypto')
const {createWebAccountRoutes,webSession}=require('./web-account-routes.cjs')
const {catalogRegistration,CATALOG_CALLBACK:CB,CATALOG_SCOPES:SCOPES}=require('./sub2api-web-catalog-provider.cjs')
const {catalogSiteFingerprint,siteFingerprint}=require('./web-grant-vault-contract.cjs'),{fixturePair}=require('./web-identity-fixture-net.cjs')
const ROOT='/studio/identity/catalog',START=ROOT+'/start',END=ROOT+'/logout',APIPREFIX='/studio/api/session/catalog/',STATUS=APIPREFIX+'status'
const PATHS=[ROOT,START,END,CB],baseScopes=['balance:read','profile','usage:read']
const rand=()=>randomBytes(32).toString('base64url'),hash=v=>createHash('sha256').update(v,'utf8').digest('hex')
const ref=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{43}$/.test(v),sameScopes=(x,y)=>Array.isArray(x)&&x.length===y.length&&[...x].sort().every((v,i)=>v===y[i])
const sameBaseSite=(a,b)=>a.environment===b.environment&&a.region===b.region&&a.tenantId===b.tenantId&&a.issuer===b.issuer
const esc=s=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
function headers(res,issuer){res.setHeader('Cache-Control','private, no-store, max-age=0');res.setHeader('Pragma','no-cache');res.setHeader('Vary','Cookie');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('X-Frame-Options','DENY');res.setHeader('Cross-Origin-Resource-Policy','same-origin');res.setHeader('Referrer-Policy',issuer?'same-origin':'no-referrer');res.setHeader('Content-Security-Policy',"default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"+(issuer?' '+issuer:''))}
function say(res,status,msg){if(res.destroyed||res.writableEnded)return;res.statusCode=status;res.setHeader('Content-Type','text/plain; charset=utf-8');res.end(msg)}
function redirect(res,location){res.writeHead(303,{Location:location});res.end()}
function disabledCatalogIdentityRoutes(){return async(req,res)=>{if(req.url===STATUS){if(req.method!=='GET'){webSession.send(res,405,{version:1,state:'method-not-allowed'});return true}webSession.send(res,501,{version:1,state:'unavailable'});return true}if(!PATHS.includes((req.url||'').split('?')[0]))return false;headers(res);say(res,501,'本站尚未登记独立目录和报价授权。');return true}}
function privateDb(dir){if(process.platform==='win32'||!path.isAbsolute(dir))throw Error('Private POSIX synthetic catalog directory required');const d=fs.lstatSync(dir);if(!d.isDirectory()||d.isSymbolicLink()||d.uid!==process.getuid()||(d.mode&0o077)!==0)throw Error('Private synthetic catalog directory required')
 const file=path.join(dir,'web-catalog-identity.sqlite');try{const fd=fs.openSync(file,fs.constants.O_WRONLY|fs.constants.O_CREAT|fs.constants.O_EXCL|fs.constants.O_NOFOLLOW,0o600);fs.closeSync(fd)}catch(e){if(e.code!=='EEXIST')throw e}
 const st=fs.lstatSync(file);if(!st.isFile()||st.isSymbolicLink()||st.uid!==process.getuid()||(st.mode&0o077)!==0)throw Error('Private synthetic catalog database required');return file}
/** Explicit synthetic host; real deployment additionally needs approved provider
 * registration, shared authority, audited credential vault and revocation worker.
 * Both providers remain server-only and use independent clients/vaults. */
function openSyntheticWebCatalogIdentity({registration,accountRegistration,baseAdapter,directory,provider,clock=Date.now,timeoutMs=8000}={}){
 const site=catalogRegistration(registration),baseSite=webSession.siteOf(accountRegistration),origin=new URL(site.origin)
 if(registration.synthetic!==true||accountRegistration.synthetic!==true||accountRegistration.sub2apiClientType!=='web_confidential'||accountRegistration.clientType!=='web'||accountRegistration.registrationVerified!==true||!sameBaseSite(site,baseSite)||accountRegistration.origin!==site.origin||accountRegistration.callback!==site.origin+'/studio/identity/callback'||accountRegistration.authorizationEndpoint!==site.issuer+'/app-oauth/authorize'||site.clientId===baseSite.clientId||!sameScopes(accountRegistration.scopes,baseScopes)||!fixturePair(site.origin,site.issuer)||site.environment!=='b-test'||!baseAdapter||!['resolveSession','isSessionCurrent'].every(k=>typeof baseAdapter[k]==='function')||!provider||!['redeem','discard','bindGrant','retireGrant','isGrantCurrent','readCatalog','drainCleanup'].every(k=>typeof provider[k]==='function')||!Number.isSafeInteger(timeoutMs)||timeoutMs<100||timeoutMs>30000)throw Error('Explicit separate synthetic catalog registration and account authority required')
 const pin=hash(JSON.stringify([catalogSiteFingerprint(site),siteFingerprint(accountRegistration)])),db=new DatabaseSync(privateDb(directory))
 const run=(q,...v)=>db.prepare(q).run(...v),get=(q,...v)=>db.prepare(q).get(...v),all=(q,...v)=>db.prepare(q).all(...v)
 function tx(fn){db.exec('BEGIN IMMEDIATE');try{const r=fn();db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}}
 try{db.exec('PRAGMA busy_timeout=2000; PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL;');tx(()=>{db.exec(`CREATE TABLE IF NOT EXISTS meta(id INTEGER PRIMARY KEY CHECK(id=1), fingerprint TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS attempts(state_hash TEXT PRIMARY KEY,base_key TEXT NOT NULL,verifier TEXT NOT NULL,expires INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS exchanges(id TEXT PRIMARY KEY,base_key TEXT NOT NULL,expires INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS grants(base_key TEXT PRIMARY KEY,base_json TEXT NOT NULL,catalog_json TEXT NOT NULL,session_ref TEXT UNIQUE NOT NULL,generation TEXT NOT NULL,grant_ref TEXT UNIQUE NOT NULL,expires INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS cleanup(grant_ref TEXT PRIMARY KEY);`);run('INSERT OR IGNORE INTO meta VALUES(1,?)',pin);if(get('SELECT fingerprint FROM meta WHERE id=1').fingerprint!==pin)throw Error('Catalog database registration mismatch')})}catch(e){db.close();throw e}
 const now=()=>clock(),key=b=>hash(JSON.stringify(b)),same=(a,b)=>webSession.sameBinding(a,b)
 function baseOf(raw){const b=webSession.bindingOf(raw);if(!webSession.sameSite(b,baseSite)||!sameScopes(b.scopes,baseScopes)||b.groupId!==undefined||b.allowedGroupIds.length!==0)throw Error('Account authority mismatch');return b}
 function rowBinding(row){return webSession.bindingOf(JSON.parse(row.catalog_json))}
 async function currentBase(req,signal){const r=await webSession.bounded(()=>baseAdapter.resolveSession(req,{signal}),signal||new AbortController().signal);if(r?.state!=='authenticated')return {state:r?.state==='expired'?'expired':r?.state==='unavailable'?'unavailable':'signed-out'};const b=baseOf(r.binding)
  if(b.expiresAt<=now())return {state:'expired'};if(await baseAdapter.isSessionCurrent(b,{signal})!==true||signal?.aborted)return {state:'signed-out'};return {state:'authenticated',binding:b}}
 function queue(id){run('INSERT OR IGNORE INTO cleanup VALUES(?)',id)}
 function retireRow(row){if(!row)return;try{provider.retireGrant(row.grant_ref,rowBinding(row))}catch{/* Still remove local authorization; durable revoke remains. */}queue(row.grant_ref);run('DELETE FROM grants WHERE base_key=?',row.base_key)}
 function retireBase(raw){const b=baseOf(raw),k=key(b);return tx(()=>{run('DELETE FROM attempts WHERE base_key=?',k);run('DELETE FROM exchanges WHERE base_key=?',k);const row=get('SELECT * FROM grants WHERE base_key=?',k);if(row)retireRow(row);return !!row})}
 function sweep(){const at=now();run('DELETE FROM attempts WHERE expires<=?',at);run('DELETE FROM exchanges WHERE expires<=?',at);for(const row of all('SELECT * FROM grants WHERE expires<=?',at))retireRow(row)}
 function liveRow(k){const row=get('SELECT * FROM grants WHERE base_key=?',k);if(!row)return undefined;if(row.expires<=now()||provider.isGrantCurrent(row.grant_ref,rowBinding(row))!==true){retireRow(row);return undefined}return row}
 async function retryCleanup(){for(const row of all('SELECT * FROM grants')){let alive=false;try{alive=await baseAdapter.isSessionCurrent(baseOf(JSON.parse(row.base_json)),{})===true}catch{/* fail closed but still retain durable cleanup */}if(!alive)tx(()=>{const latest=get('SELECT * FROM grants WHERE base_key=?',row.base_key);if(latest?.grant_ref===row.grant_ref)retireRow(latest)})}
  const jobs=tx(()=>{sweep();return all('SELECT grant_ref FROM cleanup LIMIT 32')});let completed=0,failed=0;for(const row of jobs)try{await provider.discard(row.grant_ref,{site});tx(()=>run('DELETE FROM cleanup WHERE grant_ref=?',row.grant_ref));completed++}catch{failed++}
  const extra=await provider.drainCleanup();return {completed:completed+extra.completed,failed:failed+extra.failed}}
 async function discard(id){tx(()=>queue(id));try{await provider.discard(id,{site});tx(()=>run('DELETE FROM cleanup WHERE grant_ref=?',id))}catch{/* Keep queue; no reactivation */}}
 function form(res,active){headers(res,site.issuer);res.statusCode=200;res.setHeader('Content-Type','text/html; charset=utf-8');const name=active?'撤销本次目录与报价授权':'继续到本站目录授权';res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>Studio · 独立目录授权</title><main><h1>目录和报价授权</h1><p>只读取已授权模型目录、视频规格和本站价格。不会提交生成、创建Key、扣费或读取钱包。此授权独立于本浏览器账户登录。</p><p>已登记站点：'+esc(site.issuer)+'</p><form method="post" action="'+(active?END:START)+'"><button type="submit">'+name+'</button></form><p><a href="/studio/identity">返回账户会话</a></p><p><a href="/">返回工作台</a></p></main></html>')}
 const identityHeaders=['authorization','x-user','x-user-id','x-forwarded-user','x-tenant','x-tenant-id','x-session-id','x-kejicode-group','x-group-id','x-region','x-site']
 async function identityRoutes(req,res){const raw=req.url||'',pathname=raw.split('?')[0];if(!PATHS.includes(pathname))return false;headers(res)
  if(!req.socket?.encrypted||req.headers.host!==origin.host||identityHeaders.some(k=>req.headers[k]!==undefined)){say(res,403,'未授权的站点。');return true}
  const post=pathname===START||pathname===END;if(req.method!==(post?'POST':'GET')){res.setHeader('Allow',post?'POST':'GET');say(res,405,'不支持的操作。');return true}
  if(req.headers['transfer-encoding']||(req.headers['content-length']??'0')!=='0'||raw.length>4096||pathname!==CB&&raw!==pathname){say(res,400,'请求格式无效。');return true}
  if(post&&(req.headers.origin!==origin.origin||req.headers['sec-fetch-site']&&req.headers['sec-fetch-site']!=='same-origin')){say(res,403,'请从本工作台操作。');return true}
  const ctrl=new AbortController(),signal=ctrl.signal,timer=setTimeout(()=>ctrl.abort(),timeoutMs),closed=()=>{if(!res.writableEnded)ctrl.abort()};res.once('close',closed);let grant,exchange
  const wait=fn=>webSession.bounded(fn,signal)
  try{const current=await currentBase(req,signal);if(current.state!=='authenticated'){say(res,401,'请先登录本站账户，再单独授权目录。');return true}const b=current.binding,k=key(b)
   if(pathname===ROOT){const active=tx(()=>{sweep();return !!liveRow(k)});form(res,active);return true}
   if(pathname===END){retireBase(b);redirect(res,ROOT);return true}
   if(pathname===START){const state=rand(),verifier=rand(),expires=Math.min(now()+300000,b.expiresAt);const ok=tx(()=>{sweep();if(expires<=now()||get('SELECT COUNT(*) AS n FROM attempts WHERE base_key=?',k).n>=3||get('SELECT COUNT(*) AS n FROM attempts').n>=512)return false;return run('INSERT OR IGNORE INTO attempts VALUES(?,?,?,?)',hash(state),k,verifier,expires).changes===1})
    if(!ok){say(res,409,'请重新开始目录授权。');return true}const u=new URL(site.authorizationEndpoint);u.search=new URLSearchParams({response_type:'code',client_id:site.clientId,redirect_uri:site.callback,scope:SCOPES.join(' '),state,code_challenge_method:'S256',code_challenge:createHash('sha256').update(verifier,'ascii').digest('base64url')}).toString();redirect(res,u.href);return true}
   const q=new URL(raw,site.origin).searchParams,state=q.get('state');if(!ref(state)||[...q.keys()].some(n=>!['state','code','iss','error'].includes(n)||q.getAll(n).length!==1)){say(res,400,'授权返回无效。');return true}
   exchange=rand();const a=tx(()=>{sweep();const row=get('SELECT * FROM attempts WHERE state_hash=? AND base_key=?',hash(state),k);if(!row)return null;run('DELETE FROM attempts WHERE state_hash=?',hash(state));run('INSERT INTO exchanges VALUES(?,?,?)',exchange,k,Math.min(now()+30000,b.expiresAt));return row})
   if(!a||q.has('iss')&&q.get('iss')!==site.issuer){say(res,401,'目录授权已失效或账户已切换。');return true}if(q.has('error')){say(res,403,'目录授权未同意。');return true}const code=q.get('code');if(typeof code!=='string'||!/^[A-Za-z0-9_.~-]{1,2048}$/.test(code)){say(res,400,'未收到有效授权码。');return true}
   grant=await wait(()=>provider.redeem({code,verifier:a.verifier,site,scopes:[...SCOPES],signal}))
   if(!grant||!ref(grant.grantRef)||!webSession.sameSite(grant,site)||grant.subject!==b.subject||grant.groupId!==site.groupId||!sameScopes(grant.scopes,SCOPES)||!Number.isSafeInteger(grant.expiresAt)||grant.expiresAt<=now()){say(res,401,'授权主体、分组或范围不匹配。');return true}
   if(await wait(()=>baseAdapter.isSessionCurrent(b,{signal}))!==true){say(res,409,'账户会话已变更。');return true}
   const cat=webSession.bindingOf({...site,sessionRef:rand(),generation:rand(),subject:b.subject,expiresAt:Math.min(b.expiresAt,grant.expiresAt),scopes:SCOPES,groupId:site.groupId,allowedGroupIds:[site.groupId]})
   const done=tx(()=>{const pending=get('SELECT * FROM exchanges WHERE id=? AND base_key=?',exchange,k);if(!pending||pending.expires<=now()||cat.expiresAt<=now()||signal.aborted||provider.bindGrant(grant.grantRef,cat)!==true||provider.isGrantCurrent(grant.grantRef,cat)!==true)return false
    retireRow(get('SELECT * FROM grants WHERE base_key=?',k));run('INSERT INTO grants VALUES(?,?,?,?,?,?,?)',k,JSON.stringify(b),JSON.stringify(cat),cat.sessionRef,cat.generation,grant.grantRef,cat.expiresAt);run('DELETE FROM exchanges WHERE id=?',exchange);return true})
   if(!done){say(res,409,'账户会话已变更，请重新授权。');return true}grant=undefined;redirect(res,ROOT);return true
  }catch{say(res,503,'目录授权服务暂不可用。');return true}finally{clearTimeout(timer);res.off('close',closed);if(exchange)try{tx(()=>run('DELETE FROM exchanges WHERE id=?',exchange))}catch{}if(grant&&ref(grant.grantRef))try{await discard(grant.grantRef)}catch{}}
 }
 async function currentCatalog(b,{signal}={}){const row=get('SELECT * FROM grants WHERE session_ref=? AND generation=?',b.sessionRef,b.generation);if(!row||!same(rowBinding(row),webSession.bindingOf(b)))return false
  const account=baseOf(JSON.parse(row.base_json));if(row.expires<=now()||provider.isGrantCurrent(row.grant_ref,b)!==true||await baseAdapter.isSessionCurrent(account,{signal})!==true||signal?.aborted){tx(()=>{const latest=get('SELECT * FROM grants WHERE base_key=?',row.base_key);if(latest?.grant_ref===row.grant_ref)retireRow(latest)});return false}
  const again=get('SELECT * FROM grants WHERE session_ref=? AND generation=?',b.sessionRef,b.generation);return !!again&&again.grant_ref===row.grant_ref&&provider.isGrantCurrent(again.grant_ref,b)===true
 }
 const adapter={async resolveSession(req,{signal}={}){const r=await currentBase(req,signal);if(r.state!=='authenticated')return r;const row=tx(()=>liveRow(key(r.binding)));return row?{state:'authenticated',binding:rowBinding(row)}:{state:'forbidden'}},isSessionCurrent:currentCatalog,
  async readProfile(){throw Error('Catalog authorization cannot read account profile')},async readCatalog(b,q,{signal}={}){if(!await currentCatalog(b,{signal}))throw Error('Catalog grant no longer current');const row=get('SELECT * FROM grants WHERE session_ref=? AND generation=?',b.sessionRef,b.generation);if(!row)throw Error('Catalog grant unavailable');return provider.readCatalog(b,q,{grantRef:row.grant_ref,signal})}}
 const bff=createWebAccountRoutes({origin:site.origin,sites:[{...site,webCatalog:{registered:true,models:true,mediaRead:true,mediaQuote:true,mediaTasks:false,modelCatalogPath:'/api/v1/app-oauth/models'}}],adapter})
 async function status(req,res){const answer=(code,state,fields={})=>webSession.send(res,code,{version:1,state,...fields});if(!req.socket?.encrypted||!webSession.requestAllowed(req,origin))return answer(403,'forbidden')
  if(req.method!=='GET'){res.setHeader('Allow','GET');return answer(405,'method-not-allowed')};if(req.headers['transfer-encoding']||(req.headers['content-length']??'0')!=='0')return answer(400,'invalid-request')
  const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),timeoutMs),close=()=>{if(!res.writableEnded)ctrl.abort()};res.once('close',close)
  try{const r=await webSession.bounded(()=>currentBase(req,ctrl.signal),ctrl.signal),environment=site.environment
   if(r.state!=='authenticated')return answer(r.state==='unavailable'?501:200,r.state,{environment})
   const row=tx(()=>liveRow(key(r.binding)));return row?answer(200,'granted',{environment,expiresAt:row.expires}):answer(200,'grant-required',{environment})
  }catch{return answer(503,'service-error')}finally{clearTimeout(timer);res.off('close',close)}
 }
 return {identityRoutes,catalogRoutes:async(req,res)=>{if(!req.url?.startsWith(APIPREFIX))return false;if(req.url===STATUS)await status(req,res);else await bff(req,res);return true},retireBase,retryCleanup,stats:()=>({grants:get('SELECT COUNT(*) AS n FROM grants').n,attempts:get('SELECT COUNT(*) AS n FROM attempts').n,exchanges:get('SELECT COUNT(*) AS n FROM exchanges').n,cleanup:get('SELECT COUNT(*) AS n FROM cleanup').n}),close:()=>db.close()}
}
module.exports={openSyntheticWebCatalogIdentity,disabledCatalogIdentityRoutes,CATALOG_IDENTITY_PATH:ROOT,CATALOG_IDENTITY_START:START,CATALOG_IDENTITY_LOGOUT:END}

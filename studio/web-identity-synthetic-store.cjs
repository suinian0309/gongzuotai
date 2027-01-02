// Local synthetic fixture only. Not imported by web-local.cjs or any deployed entry.
// The existing BFF/identity contracts remain the only routes; this store projects
// their common live session without adding account, entitlement or wallet data.
'use strict'
const fs = require('node:fs'), path = require('node:path')
const { DatabaseSync } = require('node:sqlite')
const { randomBytes, createHash } = require('node:crypto')
const { webSession } = require('./web-account-routes.cjs')
const { IDENTITY_CALLBACK } = require('./web-identity-routes.cjs')
const { fixturePair } = require('./web-identity-fixture-net.cjs')
const SCOPES = ['balance:read','profile','usage:read']
const rand = () => randomBytes(32).toString('base64url')
const digest = value => createHash('sha256').update(value,'utf8').digest('hex')
const randomValue = value => typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value)
const ref = value => typeof value === 'string' && /^[A-Za-z0-9_.:-]{1,128}$/.test(value)
const exactScopes = value => Array.isArray(value) && value.length === 3 && [...value].sort().every((x,i)=>x===SCOPES[i])
const sameSite = (a,b) => !!a && webSession.sameSite(a,b)
const limit = (v,low,high) => Number.isSafeInteger(v) && v>=low && v<=high
function validateRegistration(reg){
 const site=webSession.siteOf(reg)
 if(reg.synthetic!==true||site.environment!=='b-test'||!fixturePair(reg.origin,site.issuer)||
    reg.clientType!=='web'||reg.registrationVerified!==true||reg.callback!==reg.origin+IDENTITY_CALLBACK||!exactScopes(reg.scopes))throw Error('Synthetic loopback registration required')
 const endpoint=new URL(reg.authorizationEndpoint)
 if(endpoint.origin!==site.issuer||endpoint.href!==reg.authorizationEndpoint||endpoint.username||endpoint.password||endpoint.search||endpoint.hash||endpoint.pathname==='/')throw Error('Invalid synthetic issuer endpoint')
 return {...site,origin:reg.origin,callback:reg.callback,authorizationEndpoint:reg.authorizationEndpoint}
}
function secureFile(directory){
 if(!path.isAbsolute(directory))throw Error('Explicit private fixture directory required')
 const d=fs.lstatSync(directory)
 if(!d.isDirectory()||d.isSymbolicLink()||(process.platform!=='win32'&&((d.mode&0o077)!==0||d.uid!==process.getuid())))throw Error('Use a private owner-only fixture directory')
 const file=path.join(directory,'web-identity.sqlite')
 try{const fd=fs.openSync(file,fs.constants.O_WRONLY|fs.constants.O_CREAT|fs.constants.O_EXCL|fs.constants.O_NOFOLLOW,0o600);fs.closeSync(fd)}catch(e){if(e.code!=='EEXIST')throw e}
 const s=fs.lstatSync(file)
 if(!s.isFile()||s.isSymbolicLink()||(process.platform!=='win32'&&((s.mode&0o077)!==0||s.uid!==process.getuid())))throw Error('Use a private owner-only fixture database')
 return file
}
/** All objects returned from this module are server-side; synthetic profile
 * callbacks receive only a validated binding. No environment keys, public
 * URLs, production registration, real tokens or provider HTTP calls. */
function openSyntheticWebIdentity({mode,registration,directory,readProfile,grantAvailable,bindGrant,retireGrant,onSessionRetired,clock=Date.now,maxContexts=512,maxAttempts=3,contextTtlMs=600000,sessionTtlMs=86400000}={}){
 if(mode!=='synthetic-loopback'||typeof readProfile!=='function'||grantAvailable!==undefined&&typeof grantAvailable!=='function'||bindGrant!==undefined&&typeof bindGrant!=='function'||retireGrant!==undefined&&typeof retireGrant!=='function'||onSessionRetired!==undefined&&typeof onSessionRetired!=='function'||!limit(maxContexts,1,4096)||!limit(maxAttempts,1,8)||
    !limit(contextTtlMs,300000,3600000)||!limit(sessionTtlMs,1000,86400000))throw Error('Explicit local synthetic store configuration required')
 const site=validateRegistration(registration), pin=digest(JSON.stringify([site.origin,site.callback,site.authorizationEndpoint,site.environment,site.region,site.tenantId,site.issuer,site.clientId,SCOPES]))
 const cookieName='__Host-studio_synthetic_'+pin.slice(0,12)
 const db=new DatabaseSync(secureFile(directory))
 const run=(sql,...values)=>db.prepare(sql).run(...values), get=(sql,...values)=>db.prepare(sql).get(...values), all=(sql,...values)=>db.prepare(sql).all(...values)
 function tx(fn){db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result}catch(e){db.exec('ROLLBACK');throw e}}
 try{
  db.exec('PRAGMA busy_timeout=2000; PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON;')
  tx(()=>{
   db.exec(`CREATE TABLE IF NOT EXISTS registration (id INTEGER PRIMARY KEY CHECK(id=1), fingerprint TEXT NOT NULL, version INTEGER NOT NULL);
   CREATE TABLE IF NOT EXISTS contexts (browser_ref TEXT PRIMARY KEY, digest TEXT NOT NULL UNIQUE, generation TEXT NOT NULL, expires_at INTEGER NOT NULL,
     session_ref TEXT UNIQUE, grant_ref TEXT UNIQUE, subject TEXT);
   CREATE TABLE IF NOT EXISTS attempts (state_digest TEXT PRIMARY KEY, browser_ref TEXT NOT NULL REFERENCES contexts(browser_ref) ON DELETE CASCADE,
     generation TEXT NOT NULL, verifier TEXT NOT NULL, expires_at INTEGER NOT NULL);
   CREATE INDEX IF NOT EXISTS attempts_browser ON attempts(browser_ref);
   CREATE TABLE IF NOT EXISTS grant_cleanup (grant_ref TEXT PRIMARY KEY, due_at INTEGER NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('staged','queued')));`)
   run('INSERT OR IGNORE INTO registration VALUES(1,?,1)',pin)
   const row=get('SELECT fingerprint,version FROM registration WHERE id=1')
   if(row.fingerprint!==pin||row.version!==1)throw Error('Database belongs to a different synthetic registration')
  })
 }catch(e){db.close();throw e}
 const now=()=>{const value=clock();if(!Number.isSafeInteger(value)||value<1||value>8.64e15-86400000)throw Error('Invalid fixture clock');return value}
 const allowed=(s,signal)=>!signal?.aborted&&sameSite(s,site)&&s.callback===site.callback&&s.origin===site.origin&&s.authorizationEndpoint===site.authorizationEndpoint
 function cookieDigest(req){
  const raw=req.headers.cookie||'', values=raw.split(';').map(x=>x.trim()).filter(x=>x.startsWith(cookieName+'=')).map(x=>x.slice(cookieName.length+1))
  return values.length===1&&randomValue(values[0])?digest(values[0]):null
 }
 function writeCookie(res,secret,maxAge){res.setHeader('Set-Cookie',cookieName+'='+secret+'; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age='+Math.max(0,maxAge))}
 function browser(row){return row&&{browserRef:row.browser_ref,generation:row.generation}}
 function fetchContext(b){return b&&ref(b.browserRef)&&ref(b.generation)?get('SELECT * FROM contexts WHERE browser_ref=? AND generation=?',b.browserRef,b.generation):undefined}
 function fromCookie(req){const key=cookieDigest(req);return key?get('SELECT * FROM contexts WHERE digest=?',key):undefined}
 function binding(row){return row?.session_ref?webSession.bindingOf({...site,sessionRef:row.session_ref,generation:row.generation,subject:row.subject,scopes:SCOPES,expiresAt:row.expires_at}):null}
 function grantLive(row){return !row?.grant_ref||grantAvailable===undefined||grantAvailable(row.grant_ref,binding(row))===true}
 function queue(refValue,when){run(`INSERT INTO grant_cleanup VALUES(?,?,'queued') ON CONFLICT(grant_ref) DO UPDATE SET due_at=MIN(due_at,excluded.due_at),kind='queued'`,refValue,when)}
 function remove(row,when){if(row.session_ref&&onSessionRetired)try{onSessionRetired(binding(row))}catch{/* Catalog adapter must independently recheck and reconcile the base authority. */}if(row.grant_ref){if(retireGrant!==undefined)try{retireGrant(row.grant_ref,binding(row))}catch{/* Authority still invalidates and durable queue retries cleanup. */}queue(row.grant_ref,when)}run('DELETE FROM contexts WHERE browser_ref=?',row.browser_ref)}
 function sweep(when){for(const row of all('SELECT * FROM contexts WHERE expires_at<=?',when))remove(row,when);run('DELETE FROM attempts WHERE expires_at<=?',when)}
 function liveBrowser(b,when){const row=fetchContext(b);if(row&&(row.expires_at<=when||!grantLive(row))){remove(row,when);return undefined}return row}
 const authority={
  context(req,res,{site:s,bootstrap,signal}){
   if(!allowed(s,signal))return null
   let token;const at=now(),row=tx(()=>{sweep(at);const old=fromCookie(req);if(old&&grantLive(old))return old;if(old)remove(old,at);if(!bootstrap||get('SELECT COUNT(*) AS n FROM contexts').n>=maxContexts)return null
    token=rand();const result={browser_ref:rand(),generation:rand(),expires_at:at+contextTtlMs}
    run('INSERT INTO contexts(browser_ref,digest,generation,expires_at) VALUES(?,?,?,?)',result.browser_ref,digest(token),result.generation,result.expires_at);return result})
   if(token)writeCookie(res,token,Math.ceil(contextTtlMs/1000));return browser(row)
  },
  isSignedIn(b,{site:s,signal}){return allowed(s,signal)&&tx(()=>!!liveBrowser(b,now())?.session_ref)},
  putAttempt(a,{site:s,signal}){
   if(!allowed(s,signal)||!sameSite(a,site)||a.callback!==site.callback||!exactScopes(a.scopes)||!randomValue(a.state)||!randomValue(a.verifier))return false
   const at=now();if(!limit(a.expiresAt,at+1,at+300000))return false
   return tx(()=>{sweep(at);if(!liveBrowser(a,at)||get('SELECT COUNT(*) AS n FROM attempts WHERE browser_ref=?',a.browserRef).n>=maxAttempts)return false
    return run('INSERT OR IGNORE INTO attempts VALUES(?,?,?,?,?)',digest(a.state),a.browserRef,a.generation,a.verifier,a.expiresAt).changes===1})
  },
  takeAttempt(b,{site:s,signal}){
   if(!allowed(s,signal)||!randomValue(b.state))return null
   return tx(()=>{const at=now();sweep(at);if(!liveBrowser(b,at))return null
    const row=get('SELECT * FROM attempts WHERE state_digest=? AND browser_ref=? AND generation=?',digest(b.state),b.browserRef,b.generation)
    if(!row)return null;run('DELETE FROM attempts WHERE state_digest=?',row.state_digest)
    return {...site,...b,verifier:row.verifier,expiresAt:row.expires_at,scopes:[...SCOPES]}})
  },
  commitSession(b,g,{site:s,signal,req,res}){
   if(!allowed(s,signal)||!ref(g?.grantRef)||!sameSite(g,site)||!exactScopes(g.scopes)||typeof g.subject!=='string'||!/^u_[1-9][0-9]{0,30}$/.test(g.subject))return false
   const at=now();if(!limit(g.expiresAt,at+1,8.64e15))return false
   const token=rand(),exp=Math.min(g.expiresAt,at+sessionTtlMs),browserRef=rand(),generation=rand(),sessionRef=rand()
   const candidate={browser_ref:browserRef,generation,session_ref:sessionRef,grant_ref:g.grantRef,subject:g.subject,expires_at:exp}
   const done=tx(()=>{const row=liveBrowser(b,at),bound=fromCookie(req),staged=get('SELECT kind,due_at FROM grant_cleanup WHERE grant_ref=?',g.grantRef)
    if(signal?.aborted||!row||bound?.browser_ref!==row.browser_ref||bound.generation!==row.generation||staged?.kind!=='staged'||staged.due_at<=at)return false
    if(bindGrant!==undefined&&bindGrant(g.grantRef,binding(candidate))!==true||!grantLive(candidate))return false
    remove(row,at);run('DELETE FROM grant_cleanup WHERE grant_ref=?',g.grantRef)
    run('INSERT INTO contexts VALUES(?,?,?,?,?,?,?)',browserRef,digest(token),generation,exp,sessionRef,g.grantRef,g.subject);return true})
   if(done)writeCookie(res,token,Math.ceil((exp-at)/1000));return done
  },
  endSession(b,{site:s,signal,req,res}){
   if(!allowed(s,signal))return false
   const done=tx(()=>{const at=now(),row=fetchContext(b),bound=fromCookie(req);if(!row||bound?.browser_ref!==row.browser_ref||bound.generation!==row.generation)return false;remove(row,at);return true})
   if(done)writeCookie(res,'',0);return done
  }
 }
 function current(b){return tx(()=>{const row=b&&get('SELECT * FROM contexts WHERE session_ref=? AND generation=?',b.sessionRef,b.generation)
  if(!row)return false;const at=now();if(row.expires_at<=at||!grantLive(row)){remove(row,at);return false}return webSession.sameBinding(binding(row),webSession.bindingOf(b))})}
 const adapter={
  resolveSession(req,{signal}={}){if(signal?.aborted)return {state:'unavailable'};return tx(()=>{const at=now(),row=fromCookie(req)
   if(row&&row.expires_at<=at){remove(row,at);return {state:row.session_ref?'expired':'signed-out'}}
   if(row&&!grantLive(row)){remove(row,at);return {state:'signed-out'}}
   const b=binding(row);return b?{state:'authenticated',binding:b}:{state:'signed-out'}})},
  isSessionCurrent(b,{signal}={}){return !signal?.aborted&&current(b)},
  async readProfile(b,{signal}={}){if(signal?.aborted||!current(b))throw Error('Fixture session no longer current');const row=get('SELECT grant_ref FROM contexts WHERE session_ref=? AND generation=?',b.sessionRef,b.generation);if(!row?.grant_ref)throw Error('Fixture session no longer current');return readProfile(b,{signal,grantRef:row.grant_ref})}
 }
 // Issuer-grant references are opaque synthetic handles, not tokens. The
 // handoff is staged before returning it to the route, so a consumed callback
 // cannot install a session after termination and a crashed handoff is cleanable.
 function wrapProvider(mock){
  if(typeof mock?.redeem!=='function'||typeof mock?.discard!=='function')throw Error('Synthetic provider required')
  async function drain(){
   const jobs=tx(()=>{const at=now();sweep(at);return all('SELECT grant_ref FROM grant_cleanup WHERE due_at<=? ORDER BY due_at,grant_ref LIMIT 32',at).map(row=>{queue(row.grant_ref,at);return row.grant_ref})})
   let completed=0,failed=0
   // At-least-once: mock.discard must be idempotent. A crash/failure retains the job.
   for(const id of jobs)try{await mock.discard(id,{site});tx(()=>run("DELETE FROM grant_cleanup WHERE grant_ref=? AND kind='queued'",id));completed++}catch{failed++}
   return {completed,failed}
  }
  return {async redeem(args){if(!allowed(args.site,args.signal))throw Error('Invalid synthetic exchange')
   const g=await mock.redeem(args);if(!ref(g?.grantRef))return g
   const at=now();tx(()=>{if(get('SELECT 1 AS n FROM contexts WHERE grant_ref=?',g.grantRef)||get('SELECT 1 AS n FROM grant_cleanup WHERE grant_ref=?',g.grantRef))throw Error('Duplicate synthetic grant')
    run('INSERT INTO grant_cleanup VALUES(?,?,?)',g.grantRef,at+(args.signal?.aborted?0:35000),args.signal?.aborted?'queued':'staged')});return g},
   async discard(id,{site:s}){if(!ref(id)||!allowed(s))throw Error('Invalid synthetic grant discard');tx(()=>{if(!get('SELECT 1 AS n FROM contexts WHERE grant_ref=?',id))queue(id,now())});return drain()},drain}
 }
 // An upstream revocation bridge must supply an already verified exact
 // session reference and generation. It is not exposed to browser callers.
 function revokeSession(sessionRef,generation){if(!ref(sessionRef)||!ref(generation))return false
  return tx(()=>{const row=get('SELECT * FROM contexts WHERE session_ref=? AND generation=?',sessionRef,generation);if(!row)return false;remove(row,now());return true})}
 function stats(){return {contexts:get('SELECT COUNT(*) AS n FROM contexts').n,attempts:get('SELECT COUNT(*) AS n FROM attempts').n,
  sessions:get('SELECT COUNT(*) AS n FROM contexts WHERE session_ref IS NOT NULL').n,cleanup:get('SELECT COUNT(*) AS n FROM grant_cleanup').n}}
 return {authority,adapter,wrapProvider,revokeSession,stats,close:()=>db.close()}
}
module.exports={openSyntheticWebIdentity}

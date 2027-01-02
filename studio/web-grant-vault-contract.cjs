// Server-side grant credential records. No authority, cookie, key selection,
// payment, media or provider request. A trusted vault supplies synchronous CAS.
'use strict'
const {createHash}=require('node:crypto')
const identifier=x=>typeof x==='string'&&/^[A-Za-z0-9_.:-]{1,128}$/.test(x)
const grantReference=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{43}$/.test(x)
const tokenValue=x=>typeof x==='string'&&/^aat\.[A-Za-z0-9_-]{43}$/.test(x)
const time=x=>Number.isSafeInteger(x)&&x>0&&x<=8.64e15
const subject=x=>typeof x==='string'&&/^u_[1-9][0-9]{0,30}$/.test(x)
const isObject=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)
const only=(x,fields)=>isObject(x)&&Object.keys(x).every(k=>fields.includes(k))
const invalid=()=>{throw Error('Invalid Web grant vault record')}
const siteFingerprint=s=>createHash('sha256').update(JSON.stringify(['studio-web-confidential-grant-v1',s.origin,s.callback,s.authorizationEndpoint,s.environment,s.region,s.tenantId,s.issuer,s.clientId,['balance:read','profile','usage:read']])).digest('hex')
const catalogSiteFingerprint=s=>createHash('sha256').update(JSON.stringify(['studio-web-catalog-confidential-grant-v1',s.origin,s.callback,s.authorizationEndpoint,s.environment,s.region,s.tenantId,s.issuer,s.clientId,s.groupId,['media:quote','media:read','models:read','profile']])).digest('hex')
function normalizeRecord(r){
 if(!isObject(r))invalid()
 if(r.state==='revoked'){if(!only(r,['state','retiredAt'])||!time(r.retiredAt))invalid();return {state:'revoked',retiredAt:r.retiredAt}}
 if(!only(r,['state','token','expiresAt','stageUntil','subject','binding'])||!['staging','active','cleanup'].includes(r.state)||!tokenValue(r.token)||!time(r.expiresAt)||!time(r.stageUntil))invalid()
 if(r.subject!==undefined&&!subject(r.subject)||r.state==='active'&&!subject(r.subject)||r.state==='staging'&&(r.subject!==undefined||r.binding!==undefined))invalid()
 let b
 if(r.binding!==undefined){if(!subject(r.subject)||!only(r.binding,['sessionRef','generation','expiresAt'])||!identifier(r.binding.sessionRef)||!identifier(r.binding.generation)||!time(r.binding.expiresAt)||r.binding.expiresAt>r.expiresAt)invalid();b={sessionRef:r.binding.sessionRef,generation:r.binding.generation,expiresAt:r.binding.expiresAt}}
 return {state:r.state,token:r.token,expiresAt:r.expiresAt,stageUntil:r.stageUntil,...(r.subject===undefined?{}:{subject:r.subject}),...(b?{binding:b}:{})}
}
const same=(x,y)=>JSON.stringify(x)===JSON.stringify(y)
/** Irreversible states, fixed token/subject once learned, exact one-time binding.
 * No staging reversal, expiry extension, generation replacement or resurrection. */
function legalUpdate(old,next){
 old=normalizeRecord(old);next=normalizeRecord(next)
 if(old.state==='revoked')return false
 if(next.state==='revoked')return old.state==='cleanup'
 if(old.token!==next.token||old.stageUntil!==next.stageUntil||next.expiresAt>old.expiresAt)return false
 if(next.state==='cleanup')return same({...old,state:'cleanup'},next)
 if(old.state==='cleanup')return false
 if(old.state==='staging')return next.state==='active'&&next.binding===undefined
 if(old.state==='active')return next.state==='active'&&next.subject===old.subject&&next.expiresAt===old.expiresAt&&old.binding===undefined&&next.binding!==undefined
 return false
}
// A returned row is a copy: callers cannot mutate a stored credential by alias.
function createMemoryGrantVault(siteKey){
 const rows=new Map(),copy=r=>r&&{ref:r.ref,revision:r.revision,record:normalizeRecord(r.record)}
 return Object.freeze({version:1,siteKey,encrypted:false,syntheticOnly:true,
  get(ref){return copy(rows.get(ref))},list(){return [...rows.values()].map(copy)},
  create(ref,input,cap){const record=normalizeRecord(input);if(!grantReference(ref)||record.state!=='staging'||rows.has(ref))return false
   const live=[...rows.values()].filter(r=>r.record.state!=='revoked');if(live.length>=cap||live.some(r=>r.record.token===record.token))return false
   rows.set(ref,{ref,revision:1,record});const retired=[...rows.values()].filter(r=>r.record.state==='revoked').sort((a,b)=>a.record.retiredAt-b.record.retiredAt);while(retired.length>cap*2)rows.delete(retired.shift().ref);return true},
  compareAndSwap(ref,revision,input){const row=rows.get(ref),record=normalizeRecord(input);if(!row||row.revision!==revision||!legalUpdate(row.record,record))return false;rows.set(ref,{ref,revision:revision+1,record});return true}
 })
}
module.exports={siteFingerprint,catalogSiteFingerprint,normalizeRecord,legalUpdate,grantReference,tokenValue,createMemoryGrantVault}

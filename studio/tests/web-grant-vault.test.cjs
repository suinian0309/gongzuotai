'use strict'
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{randomBytes}=require('node:crypto'),{DatabaseSync}=require('node:sqlite')
const {openSyntheticEncryptedGrantVault}=require('../web-grant-vault-synthetic.cjs'),{createSub2ApiWebProvider}=require('../sub2api-web-provider.cjs')
const rand=()=>randomBytes(32).toString('base64url')
const reg={synthetic:true,registrationVerified:true,clientType:'web',sub2apiClientType:'web_confidential',environment:'b-test',origin:'https://studio.fixture.test:55489',issuer:'https://issuer.fixture.test:55519',callback:'https://studio.fixture.test:55489/studio/identity/callback',authorizationEndpoint:'https://issuer.fixture.test:55519/app-oauth/authorize',clientId:'fixture-studio',tenantId:'fixture-tenant',region:'fixture',scopes:['profile','balance:read','usage:read']}
const staging=now=>({state:'staging',token:'aat.'+rand(),expiresAt:now+900000,stageUntil:now+60000})
function setup(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'studio-grant-vault-'));let v;t.after(()=>{v?.close();fs.rmSync(dir,{recursive:true,force:true})});const args={mode:'synthetic-encrypted-loopback',registration:reg,directory:dir,keyId:'synthetic-key-v1',key:randomBytes(32)};return {dir,args,open:(more={})=>{v?.close();v=openSyntheticEncryptedGrantVault({...args,...more});return v},close:()=>{v?.close();v=undefined}}}
test('AEAD encrypted storage: no raw key/token/subject/generation, repeated restart and CAS generation/expiry/tombstone rules',t=>{
 const f=setup(t),now=Date.now(),v=f.open(),ref=rand(),other=rand(),r=staging(now),second=staging(now)
 assert.equal(v.create(ref,r,4),true);assert.equal(v.create(other,r,4),false);assert.equal(v.create(other,second,4),true)
 const active={...r,state:'active',subject:'u_1234567'},bound={...active,binding:{sessionRef:rand(),generation:rand(),expiresAt:active.expiresAt-1000}}
 assert.equal(v.compareAndSwap(ref,1,active),true);assert.equal(v.compareAndSwap(ref,1,active),false);assert.equal(v.compareAndSwap(ref,2,bound),true)
 assert.equal(v.compareAndSwap(ref,3,{...bound,binding:{...bound.binding,generation:rand()}}),false);assert.equal(v.compareAndSwap(ref,3,{...bound,expiresAt:bound.expiresAt+1}),false)
 let raw=fs.readFileSync(path.join(f.dir,'web-grants-encrypted.sqlite'));for(const value of [r.token,second.token,active.subject,bound.binding.generation,bound.binding.sessionRef,f.args.key])assert.equal(raw.includes(Buffer.from(value)),false)
 const latest=f.open();assert.deepEqual(latest.get(ref).record,bound);assert.equal(latest.compareAndSwap(ref,3,{...bound,state:'cleanup'}),true);assert.equal(latest.compareAndSwap(ref,4,bound),false);assert.equal(latest.compareAndSwap(ref,4,{state:'revoked',retiredAt:now+1}),true)
 const closed=f.open();assert.deepEqual(closed.get(ref).record,{state:'revoked',retiredAt:now+1});assert.equal(closed.compareAndSwap(ref,5,bound),false)
 assert.equal(fs.statSync(path.join(f.dir,'web-grants-encrypted.sqlite')).mode&0o077,0)
})
test('wrong key, wrong key ID, different registration, swapped ciphertext, missing reviewed production vault fail closed',t=>{
 const f=setup(t),now=Date.now(),ref=rand(),other=rand(),v=f.open();assert.equal(v.create(ref,staging(now),4),true);assert.equal(v.create(other,staging(now),4),true);f.close()
 assert.throws(()=>f.open({key:randomBytes(32)}),/authentication failed/);assert.throws(()=>f.open({keyId:'different'}),/authentication failed/);assert.throws(()=>f.open({registration:{...reg,tenantId:'different-tenant'}}),/authentication failed/)
 assert.throws(()=>f.open({registration:{...reg,synthetic:false}}));assert.throws(()=>f.open({key:undefined}));f.open();f.close()
 const db=new DatabaseSync(path.join(f.dir,'web-grants-encrypted.sqlite')),source=db.prepare('SELECT nonce,ciphertext,tag FROM grants WHERE ref=?').get(ref);db.prepare('UPDATE grants SET nonce=?,ciphertext=?,tag=? WHERE ref=?').run(source.nonce,source.ciphertext,source.tag,other);db.close();assert.throws(()=>f.open(),/authentication failed/)
 const production={...reg,synthetic:false,environment:'production',origin:'https://studio.example.test',issuer:'https://issuer.example.test',callback:'https://studio.example.test/studio/identity/callback',authorizationEndpoint:'https://issuer.example.test/app-oauth/authorize'}
 assert.throws(()=>createSub2ApiWebProvider({registration:production,clientSecret:rand()}),/Reviewed server credential vault required/)
})
test('two SQLite connections use authenticated CAS; cleanup and tombstone cannot be reversed by stale writers',t=>{
 const f=setup(t),now=Date.now(),v=f.open(),ref=rand(),r=staging(now);assert.equal(v.create(ref,r,4),true)
 const other=openSyntheticEncryptedGrantVault(f.args);t.after(()=>other.close());const stale=v.get(ref),active={...r,state:'active',subject:'u_2'}
 assert.equal(other.compareAndSwap(ref,1,active),true);assert.equal(v.compareAndSwap(ref,stale.revision,{...r,state:'cleanup'}),false)
 const live=v.get(ref);assert.equal(v.compareAndSwap(ref,live.revision,{...live.record,state:'cleanup'}),true);assert.equal(other.compareAndSwap(ref,2,{...active,binding:{sessionRef:rand(),generation:rand(),expiresAt:active.expiresAt}}),false)
 assert.equal(other.compareAndSwap(ref,3,{state:'revoked',retiredAt:now}),true);assert.equal(v.compareAndSwap(ref,4,active),false);assert.equal(v.get(ref).record.state,'revoked')
})

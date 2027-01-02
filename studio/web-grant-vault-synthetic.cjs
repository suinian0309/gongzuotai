// Explicit local synthetic credential vault; not a production KMS/secret store.
// Only authenticated ciphertext is written to SQLite, including its journal.
'use strict'
const fs=require('node:fs'),path=require('node:path'),{DatabaseSync}=require('node:sqlite')
const {randomBytes,createCipheriv,createDecipheriv}=require('node:crypto')
const {webSession}=require('./web-account-routes.cjs'),{fixturePair}=require('./web-identity-fixture-net.cjs')
const {siteFingerprint,catalogSiteFingerprint,normalizeRecord,legalUpdate,grantReference}=require('./web-grant-vault-contract.cjs')
const invalid=()=>{throw Error('Synthetic Web credential vault unavailable or authentication failed')}
function privateFile(dir,purpose){
 if(process.platform==='win32'||!path.isAbsolute(dir))invalid() // POSIX owner mode verified only; no unverified Windows ACL assumption.
 const d=fs.lstatSync(dir);if(!d.isDirectory()||d.isSymbolicLink()||d.uid!==process.getuid()||(d.mode&0o077)!==0)invalid()
 const file=path.join(dir,purpose==='catalog'?'web-catalog-grants-encrypted.sqlite':'web-grants-encrypted.sqlite')
 try{const fd=fs.openSync(file,fs.constants.O_WRONLY|fs.constants.O_CREAT|fs.constants.O_EXCL|fs.constants.O_NOFOLLOW,0o600);fs.closeSync(fd)}catch(e){if(e.code!=='EEXIST')invalid()}
 const s=fs.lstatSync(file);if(!s.isFile()||s.isSymbolicLink()||s.uid!==process.getuid()||(s.mode&0o077)!==0)invalid();return file
}
function openSyntheticEncryptedGrantVault({mode,registration,directory,keyId,key,purpose='account'}={}){
 const catalog=purpose==='catalog';if(!catalog&&purpose!=='account')invalid()
 if(mode!=='synthetic-encrypted-loopback'||!registration||registration.synthetic!==true||registration.registrationVerified!==true||registration.clientType!=='web'||registration.sub2apiClientType!==(catalog?'web_catalog_confidential':'web_confidential')||
 registration.environment!=='b-test'||!fixturePair(registration.origin,registration.issuer)||registration.callback!==registration.origin+(catalog?'/studio/identity/catalog/callback':'/studio/identity/callback')||registration.authorizationEndpoint!==registration.issuer+'/app-oauth/authorize'||
 !Array.isArray(registration.scopes)||[...registration.scopes].sort().join(' ')!==(catalog?'media:quote media:read models:read profile':'balance:read profile usage:read')||catalog&&(!Number.isSafeInteger(registration.groupId)||registration.groupId<=0)||typeof keyId!=='string'||!/^[A-Za-z0-9_-]{1,64}$/.test(keyId)||!Buffer.isBuffer(key)||key.length!==32)invalid()
 webSession.siteOf(registration);const pin=(catalog?catalogSiteFingerprint:siteFingerprint)(registration),db=new DatabaseSync(privateFile(directory,purpose)),secret=Buffer.from(key);let closed=false
 const run=(sql,...v)=>db.prepare(sql).run(...v),get=(sql,...v)=>db.prepare(sql).get(...v),all=(sql,...v)=>db.prepare(sql).all(...v)
 function tx(fn){db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result}catch(e){db.exec('ROLLBACK');throw e}}
 const aad=(ref,rev)=>Buffer.from(JSON.stringify(['studio-grant-encrypted-v1',pin,keyId,ref,rev]),'utf8')
 function seal(ref,rev,value){const nonce=randomBytes(12),cipher=createCipheriv('aes-256-gcm',secret,nonce);cipher.setAAD(aad(ref,rev));const body=Buffer.from(JSON.stringify(value),'utf8');try{const ciphertext=Buffer.concat([cipher.update(body),cipher.final()]);return [nonce,ciphertext,cipher.getAuthTag()]}finally{body.fill(0)}}
 function unseal(ref,rev,nonce,ciphertext,tag){let body;try{if(nonce.length!==12||tag.length!==16||ciphertext.length<1||ciphertext.length>8192)invalid();const decipher=createDecipheriv('aes-256-gcm',secret,Buffer.from(nonce));decipher.setAAD(aad(ref,rev));decipher.setAuthTag(Buffer.from(tag));body=Buffer.concat([decipher.update(Buffer.from(ciphertext)),decipher.final()]);return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(body))}catch{invalid()}finally{body?.fill(0)}}
 function decode(row){if(!row)return undefined;if(!grantReference(row.ref)||!Number.isSafeInteger(row.revision)||row.revision<1)invalid();return {ref:row.ref,revision:row.revision,record:normalizeRecord(unseal(row.ref,row.revision,row.nonce,row.ciphertext,row.tag))}}
 const allRows=()=>{if(get('SELECT COUNT(*) AS n FROM grants').n>16384||get('SELECT 1 AS n FROM grants WHERE length(nonce)<>12 OR length(tag)<>16 OR length(ciphertext)>8192 OR length(ciphertext)<1 LIMIT 1'))invalid();return all('SELECT * FROM grants').map(decode)}
 try{
  db.exec('PRAGMA busy_timeout=2000; PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL; PRAGMA secure_delete=ON;')
  tx(()=>{db.exec(`CREATE TABLE IF NOT EXISTS meta(id INTEGER PRIMARY KEY CHECK(id=1), fingerprint TEXT NOT NULL, key_id TEXT NOT NULL, nonce BLOB NOT NULL, ciphertext BLOB NOT NULL, tag BLOB NOT NULL);
   CREATE TABLE IF NOT EXISTS grants(ref TEXT PRIMARY KEY, revision INTEGER NOT NULL, nonce BLOB NOT NULL, ciphertext BLOB NOT NULL, tag BLOB NOT NULL);`)
   let m=get('SELECT * FROM meta WHERE id=1');if(!m){if(get('SELECT COUNT(*) AS n FROM grants').n!==0)invalid();run('INSERT INTO meta VALUES(1,?,?,?,?,?)',pin,keyId,...seal('@key-check',1,{check:'studio-grant-v1'}));m=get('SELECT * FROM meta WHERE id=1')}
   if(m.fingerprint!==pin||m.key_id!==keyId||unseal('@key-check',1,m.nonce,m.ciphertext,m.tag).check!=='studio-grant-v1')invalid();allRows() // wrong key/tampering fails at open, before route registration.
  })
 }catch(e){db.close();secret.fill(0);invalid()}
 const row=ref=>{if(get('SELECT 1 AS n FROM grants WHERE ref=? AND (length(nonce)<>12 OR length(tag)<>16 OR length(ciphertext)>8192 OR length(ciphertext)<1)',ref))invalid();return decode(get('SELECT * FROM grants WHERE ref=?',ref))}
 const vault={version:1,siteKey:pin,encrypted:true,syntheticOnly:true,
  get(ref){if(!grantReference(ref))invalid();return row(ref)},list(){return allRows()},
  create(ref,input,cap){const record=normalizeRecord(input);if(!grantReference(ref)||record.state!=='staging'||!Number.isSafeInteger(cap)||cap<1||cap>4096)invalid()
   return tx(()=>{const rows=allRows(),live=rows.filter(r=>r.record.state!=='revoked');if(rows.some(r=>r.ref===ref)||live.length>=cap||live.some(r=>r.record.token===record.token))return false
    const retired=rows.filter(r=>r.record.state==='revoked').sort((a,b)=>a.record.retiredAt-b.record.retiredAt);while(retired.length>cap*2)run('DELETE FROM grants WHERE ref=?',retired.shift().ref)
    return run('INSERT INTO grants VALUES(?,1,?,?,?)',ref,...seal(ref,1,record)).changes===1})},
  compareAndSwap(ref,rev,input){const record=normalizeRecord(input);if(!grantReference(ref)||!Number.isSafeInteger(rev)||rev<1||rev>=Number.MAX_SAFE_INTEGER)invalid()
   return tx(()=>{const current=row(ref);if(!current||current.revision!==rev||!legalUpdate(current.record,record))return false
    return run('UPDATE grants SET revision=?,nonce=?,ciphertext=?,tag=? WHERE ref=? AND revision=?',rev+1,...seal(ref,rev+1,record),ref,rev).changes===1})},
  close(){if(!closed){closed=true;try{db.close()}finally{secret.fill(0)}}}
 }
 return Object.freeze(vault)
}
module.exports={openSyntheticEncryptedGrantVault}

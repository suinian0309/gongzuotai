'use strict'
const {isAbsolute}=require('node:path'),{createHash}=require('node:crypto')
const {ProjectError,ownerKey}=require('./web-project-store.cjs')
const fail=(n,s)=>{throw new ProjectError(n,s)}
const fileMax=16*1024*1024,uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(s)
const extensions={'image/png':['png'],'image/jpeg':['jpeg','jpg'],'image/webp':['webp'],'video/mp4':['mp4'],'text/plain':['txt']}
function validName(n,type){
 return typeof n==='string'&&n.lastIndexOf('.')>0&&n.length<=100&&n===n.trim()&&!/[\\/<>:"|?*\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(n)&&!n.startsWith('.')&&!/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(n)&&extensions[type]?.includes(n.split('.').at(-1).toLowerCase())
}
function validate(n,type,b){
 if(!Object.hasOwn(extensions,type)||!validName(n,type)||!Buffer.isBuffer(b)||!b.length)fail(422,'unsupported-file')
 if(b.length>fileMax)fail(413,'too-large')
 const eq=(i,s)=>b.subarray(i,i+s.length).equals(Buffer.from(s,'latin1'))
 let ok=type==='image/png'?b.length>=45&&eq(0,'\x89PNG\r\n\x1a\n')&&eq(12,'IHDR')&&eq(b.length-8,'IEND'):
 type==='image/jpeg'?b.length>=12&&eq(0,'\xff\xd8\xff')&&eq(b.length-2,'\xff\xd9'):
 type==='image/webp'?b.length>=20&&eq(0,'RIFF')&&eq(8,'WEBP')&&b.readUInt32LE(4)===b.length-8:
 type==='video/mp4'?b.length>=20&&eq(4,'ftyp')&&b.readUInt32BE(0)>=16&&b.readUInt32BE(0)<=b.length:false
 if(type==='text/plain'){try{ok=!/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(new TextDecoder('utf-8',{fatal:true}).decode(b))}catch{ok=false}}
 if(!ok)fail(422,'unsupported-file')
}
function createAssetStore({filename,maxBytesPerOwner=80*1024*1024,maxFiles=160}={}){
 if(typeof filename!=='string'||!isAbsolute(filename)||![maxBytesPerOwner,maxFiles].every(x=>Number.isSafeInteger(x)&&x>0)||maxFiles>500)throw Error('Explicit private file and bounded asset limits required')
 const db=new(require('node:sqlite').DatabaseSync)(filename)
 db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=1500; CREATE TABLE IF NOT EXISTS studio_asset_v1(owner TEXT NOT NULL,id TEXT NOT NULL,name TEXT NOT NULL,mime TEXT NOT NULL,bytes INTEGER NOT NULL,saved INTEGER NOT NULL,digest TEXT NOT NULL,body BLOB NOT NULL,PRIMARY KEY(owner,id)) WITHOUT ROWID; CREATE TABLE IF NOT EXISTS studio_asset_removed_v1(owner TEXT NOT NULL,id TEXT NOT NULL,PRIMARY KEY(owner,id)) WITHOUT ROWID')
 const meta='id,name,mime,bytes,saved AS savedAt',q=x=>db.prepare(x),directory=q('SELECT '+meta+' FROM studio_asset_v1 WHERE owner=? ORDER BY saved DESC,id'),info=q('SELECT '+meta+',digest FROM studio_asset_v1 WHERE owner=? AND id=?'),read=q('SELECT '+meta+',body FROM studio_asset_v1 WHERE owner=? AND id=?'),usage=q('SELECT COALESCE(SUM(bytes),0) AS used,COUNT(*) AS files FROM studio_asset_v1 WHERE owner=?'),insert=q('INSERT INTO studio_asset_v1 VALUES(?,?,?,?,?,?,?,?)'),del=q('DELETE FROM studio_asset_v1 WHERE owner=? AND id=?')
 const retired=q('SELECT 1 FROM studio_asset_removed_v1 WHERE owner=? AND id=?'),retire=q('INSERT INTO studio_asset_removed_v1 VALUES(?,?)')
 const requireId=s=>{if(!uuid(s))fail(400,'invalid-id')}
 return {list(b){const k=ownerKey(b);return {assets:directory.all(k),used:usage.get(k).used,capacity:maxBytesPerOwner,maxFiles,fileLimit:fileMax}},
 read(b,id){requireId(id);const row=read.get(ownerKey(b),id);if(!row)fail(404,'not-found');return row},
 remove(b,id){requireId(id);const k=ownerKey(b);db.exec('BEGIN IMMEDIATE');try{if(!del.run(k,id).changes)fail(404,'not-found');retire.run(k,id);db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}},
 save(b,id,name,mime,raw){requireId(id);validate(name,mime,raw);const k=ownerKey(b),digest=createHash('sha256').update(raw).digest('hex')
 db.exec('BEGIN IMMEDIATE');try{if(retired.get(k,id))fail(409,'removed-file');const current=info.get(k,id);if(current){if(current.name!==name||current.mime!==mime||current.digest!==digest)fail(409,'different-file');db.exec('COMMIT');const {digest:_,...asset}=current;return {changed:false,asset}}
 const u=usage.get(k);if(u.files>=maxFiles||u.used+raw.length>maxBytesPerOwner)fail(507,'capacity-reached')
 const savedAt=Date.now();insert.run(k,id,name,mime,raw.length,savedAt,digest,raw);db.exec('COMMIT');return {changed:true,asset:{id,name,mime,bytes:raw.length,savedAt}}
 }catch(e){db.exec('ROLLBACK');throw e}},close:()=>db.close()}
}
module.exports={createAssetStore,uuid,fileMax,validName,extensions}

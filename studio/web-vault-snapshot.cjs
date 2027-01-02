'use strict'
// Independent, operator-driven local backup for Studio's private SQLite vaults.
// Refuses unrelated databases and existing destination directories. No network.
const fs=require('node:fs'),fsp=require('node:fs/promises'),path=require('node:path'),{createHash}=require('node:crypto')
const {DatabaseSync,backup}=require('node:sqlite')
const allowed=new Set(['studio_project_versions_v1','studio_asset_v1','studio_asset_removed_v1'])
const fail=s=>{throw Error(s)}
const absolute=p=>{if(typeof p!=='string'||!path.isAbsolute(p))fail('An explicit absolute path is required.');return path.normalize(p)}
const file=async p=>{if(!(await fsp.lstat(p)).isFile())fail('Expected a regular file, not a link or directory.')}
const sha=async p=>{const h=createHash('sha256');for await(const b of fs.createReadStream(p))h.update(b);return h.digest('hex')}
function schema(db){const tables=db.prepare('SELECT name FROM sqlite_schema WHERE type IN (\'table\',\'view\',\'trigger\') AND substr(name,1,7) != \'sqlite_\' ORDER BY name').all().map(x=>x.name)
 if(!tables.length||tables.some(x=>!allowed.has(x)))fail('This is not a standalone Studio private vault.');if(tables.includes('studio_asset_v1')!==tables.includes('studio_asset_removed_v1'))fail('Unrecognized asset schema.');return tables}
function inspect(db){
 const tables=schema(db),check=db.prepare('PRAGMA integrity_check').all()
 if(check.length!==1||check[0].integrity_check!=='ok')fail('Snapshot failed SQLite integrity check.')
 const summary={}
 for(const table of tables){const row=db.prepare('SELECT count(*) AS n FROM '+table).get();summary[table]=row.n}
 // Validate essential stored byte and version invariants, without printing any private row.
 if(tables.includes('studio_asset_v1')&&db.prepare('SELECT 1 FROM studio_asset_v1 WHERE bytes < 1 OR bytes != length(body) OR length(digest) != 64 LIMIT 1').get())fail('Invalid asset size or digest.')
 if(tables.includes('studio_project_versions_v1')&&db.prepare('SELECT 1 FROM studio_project_versions_v1 WHERE revision < 1 OR bytes != length(CAST(archive AS BLOB)) LIMIT 1').get())fail('Invalid project version or size.')
 return summary
}
const dbFile='studio-vault.sqlite',manifest='manifest.json'
async function checked(dir){
 dir=absolute(dir);if(!(await fsp.lstat(dir)).isDirectory())fail('Expected a private snapshot directory.')
 const p=path.join(dir,dbFile),m=path.join(dir,manifest);await file(m);await file(p);for(const suffix of ['-wal','-shm','-journal']){try{await fsp.lstat(p+suffix);fail('Unexpected sidecar in closed snapshot.')}catch(e){if(e.code!=='ENOENT')throw e}}
 if((await fsp.stat(m)).size>8192)fail('Invalid manifest size.')
 const v=JSON.parse(await fsp.readFile(m,'utf8'));if(v?.format!=='kejicode.studio.private-vault'||v.version!==1||!Number.isSafeInteger(v.bytes)||v.bytes<1||!/^[a-f0-9]{64}$/.test(v.sha256)||typeof v.counts!=='object'||!v.counts)fail('Invalid snapshot manifest.')
 if((await fsp.stat(p)).size!==v.bytes||await sha(p)!==v.sha256)fail('Snapshot bytes do not match manifest.')
 const db=new DatabaseSync(p,{readOnly:true});let counts;try{counts=inspect(db)}finally{db.close()}
 if(JSON.stringify(counts)!==JSON.stringify(v.counts))fail('Snapshot tables do not match manifest.');return {p,v}
}
async function createSnapshot(source,output){
 source=absolute(source);output=absolute(output);await file(source);const db=new DatabaseSync(source,{readOnly:true});let created=false
 try{schema(db);await fsp.mkdir(output,{recursive:false,mode:0o700});created=true
 const dest=path.join(output,dbFile);await fsp.writeFile(dest,'',{flag:'wx',mode:0o600});await backup(db,dest,{rate:128})
 const copy=new DatabaseSync(dest);let counts;try{copy.exec('PRAGMA journal_mode=DELETE');counts=inspect(copy)}finally{copy.close()}
 const v={format:'kejicode.studio.private-vault',version:1,createdAt:new Date().toISOString(),bytes:(await fsp.stat(dest)).size,sha256:await sha(dest),counts}
 // Publishing the manifest last makes incomplete backups unambiguously unusable.
 await fsp.writeFile(path.join(output,manifest),JSON.stringify(v,null,2)+'\n',{flag:'wx',mode:0o600});await checked(output);return v
 }catch(e){if(created)throw Error('New backup directory may be incomplete; do not use it until verification passes.',{cause:e});throw e}finally{db.close()}
}
async function restoreNew(snapshot,output){
 const {p,v}=await checked(snapshot);output=absolute(output);await fsp.mkdir(output,{recursive:false,mode:0o700})
 const dest=path.join(output,dbFile);await fsp.copyFile(p,dest,fs.constants.COPYFILE_EXCL);await fsp.chmod(dest,0o600)
 if(await sha(dest)!==v.sha256)fail('Restored file differs; do not activate it.')
 const db=new DatabaseSync(dest,{readOnly:true});try{inspect(db)}finally{db.close()};return {bytes:v.bytes,counts:v.counts}
}
if(require.main===module)(async()=>{const [op,a,b,...rest]=process.argv.slice(2);if(rest.length)fail('Unexpected argument.')
 const r=op==='snapshot'&&a&&b?await createSnapshot(a,b):op==='verify'&&a&&!b?(await checked(a)).v:op==='restore-new'&&a&&b?await restoreNew(a,b):fail('Usage: snapshot ABS_SOURCE_DB NEW_ABS_DIR | verify ABS_SNAPSHOT_DIR | restore-new ABS_SNAPSHOT_DIR NEW_ABS_DIR')
 console.log(JSON.stringify({status:'verified',bytes:r.bytes,counts:r.counts}))
})().catch(()=>{console.error('Vault operation failed. Verify explicit paths, schema, capacity and access. Never activate a partial output.');process.exitCode=1})
module.exports={createSnapshot,checked,restoreNew}

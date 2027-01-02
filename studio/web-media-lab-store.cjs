'use strict'
const {DatabaseSync}=require('node:sqlite'),{createHash,randomUUID}=require('node:crypto')
const LIMIT=4*1024*1024
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(v)
const group=v=>Number.isSafeInteger(v)&&v>0
const scenarios=['success','failure','unknown'],kinds=['image','video']
class LabError extends Error{constructor(status,state){super(state);this.status=status;this.state=state}}
const fail=(n,s)=>{throw new LabError(n,s)}
function makeFixture(value,mediaKind){
 if(!Buffer.isBuffer(value)||value.length<32||value.length>LIMIT)throw Error('Invalid fixed synthetic media fixture bytes')
 const valid=mediaKind==='video'?value.toString('ascii',4,8)==='ftyp':
 value.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))&&value.readUInt32BE(8)===13&&value.toString('ascii',12,16)==='IHDR'&&value.readUInt32BE(16)===1024&&value.readUInt32BE(20)===1024
 if(!valid)throw Error('Invalid fixed synthetic media fixture format')
 const bytes=Buffer.from(value)
 return {bytes,sha:createHash('sha256').update(bytes).digest('hex'),mime:mediaKind==='video'?'video/mp4':'image/png'}
}
function createMediaLabStore({filename,fixtureBytes,imageFixtureBytes,queueMs=2500,runMs=2500}={}){
 if(typeof filename!=='string'||!filename||![queueMs,runMs].every(v=>Number.isInteger(v)&&v>=300&&v<=60000))throw Error('Invalid synthetic media store')
 // ONLY explicitly supplied operator-created test fixtures are returned.
 // Video fixture is always required by this existing store; image support is an explicit addition.
 const fixtures={video:makeFixture(fixtureBytes,'video'),...(imageFixtureBytes!==undefined?{image:makeFixture(imageFixtureBytes,'image')}:{})}
 const configured=kinds.filter(k=>Object.hasOwn(fixtures,k))
 const db=new DatabaseSync(filename)
 db.exec("PRAGMA journal_mode=WAL; PRAGMA busy_timeout=500; CREATE TABLE IF NOT EXISTS lab_tasks(owner TEXT NOT NULL, op TEXT NOT NULL, grp INTEGER NOT NULL, scenario TEXT NOT NULL, state TEXT NOT NULL, created INTEGER NOT NULL, updated INTEGER NOT NULL, start_at INTEGER NOT NULL, finish_at INTEGER NOT NULL, fixture_sha TEXT NOT NULL, media_kind TEXT NOT NULL DEFAULT 'video', PRIMARY KEY(owner,op)); CREATE TABLE IF NOT EXISTS lab_batch_spaces(owner TEXT PRIMARY KEY, ref TEXT NOT NULL UNIQUE)")
 // Local synthetic store only: preserve all previously created video UUIDs and fixture digests.
 db.exec('BEGIN IMMEDIATE')
 try{if(!db.prepare('PRAGMA table_info(lab_tasks)').all().some(c=>c.name==='media_kind'))db.exec("ALTER TABLE lab_tasks ADD COLUMN media_kind TEXT NOT NULL DEFAULT 'video'")
  db.exec('COMMIT')
 }catch(e){db.exec('ROLLBACK');db.close();throw e}
 const publicTask=r=>{
  if(!kinds.includes(r.media_kind))fail(409,'result-unavailable')
  return {operationId:r.op,groupId:r.grp,scenario:r.scenario,state:r.state,createdAt:r.created,updatedAt:r.updated,resultAvailable:r.state==='completed'&&r.fixture_sha===fixtures[r.media_kind]?.sha,kind:'synthetic-local',mediaKind:r.media_kind,...(r.media_kind==='video'?{model:'synthetic-fixed-video',seconds:15,resolution:'720p'}:{model:'synthetic-fixed-image',width:1024,height:1024}),automaticRetry:false}
 }
 const row=(owner,op,g)=>{const r=db.prepare('SELECT * FROM lab_tasks WHERE owner=? AND op=? AND grp=?').get(owner,op,g);if(!r)fail(404,'not-found');return r}
 function permitted(row,allowedKinds){if(!allowedKinds.includes(row.media_kind))fail(403,'forbidden');return row}
 function advance(now=Date.now()){
  // Internal deterministic provider mock; receipt GET never runs the worker.
  db.exec('BEGIN IMMEDIATE')
  try{
   db.prepare("UPDATE lab_tasks SET state='running',updated=start_at WHERE state='queued' AND start_at<=?").run(now)
   db.prepare("UPDATE lab_tasks SET state=CASE scenario WHEN 'success' THEN 'completed' WHEN 'failure' THEN 'failed' ELSE 'unknown' END,updated=finish_at WHERE state='running' AND finish_at<=?").run(now)
   db.exec('COMMIT')
  }catch(e){db.exec('ROLLBACK');throw e}
 }
 let closed=false
 const timer=setInterval(()=>{if(!closed){try{advance()}catch{/* unavailable; do not invent a result */}}},100);timer.unref()
 function create(owner,{operationId,groupId,scenario,mediaKind}){
  if(typeof owner!=='string'||!uuid(operationId)||!group(groupId)||!scenarios.includes(scenario)||!configured.includes(mediaKind))fail(400,'invalid-request')
  const now=Date.now()
  db.exec('BEGIN IMMEDIATE')
  try{
   if(db.prepare('SELECT 1 FROM lab_tasks WHERE owner=? AND op=?').get(owner,operationId))fail(409,'original-operation-exists')
   if(db.prepare('SELECT COUNT(*) c FROM lab_tasks WHERE owner=?').get(owner).c>=40)fail(429,'lab-limit')
   db.prepare("INSERT INTO lab_tasks(owner,op,grp,scenario,state,created,updated,start_at,finish_at,fixture_sha,media_kind) VALUES(?,?,?,?, 'queued',?,?,?,?,?,?)").run(owner,operationId,groupId,scenario,now,now,now+queueMs,now+queueMs+runMs,fixtures[mediaKind].sha,mediaKind)
   const task=publicTask(row(owner,operationId,groupId));db.exec('COMMIT');return task
  }catch(e){db.exec('ROLLBACK');throw e}
 }
 function get(owner,operationId,groupId,allowedKinds=configured){return publicTask(permitted(row(owner,operationId,groupId),allowedKinds))}
 function cancel(owner,operationId,groupId,allowedKinds=configured){
  db.exec('BEGIN IMMEDIATE')
  try{
   const r=permitted(row(owner,operationId,groupId),allowedKinds)
   if(!['queued','running'].includes(r.state))fail(409,'not-cancellable')
   db.prepare("UPDATE lab_tasks SET state='cancelled', updated=? WHERE owner=? AND op=? AND grp=? AND state IN ('queued','running')").run(Date.now(),owner,operationId,groupId)
   const out=publicTask(row(owner,operationId,groupId));db.exec('COMMIT');return out
  }catch(e){db.exec('ROLLBACK');throw e}
 }
 function result(owner,operationId,groupId,allowedKinds=configured){
  const r=permitted(row(owner,operationId,groupId),allowedKinds),fixture=fixtures[r.media_kind]
  if(r.state!=='completed'||!fixture||r.fixture_sha!==fixture.sha)fail(409,'result-unavailable') // never replace original bytes, even after restart
  return {bytes:Buffer.from(fixture.bytes),sha:fixture.sha,mime:fixture.mime}
 }
 // Opaque random browser recovery namespace; not an account token, a task, or a ledger.
 function batchSpace(owner){
  if(typeof owner!=='string'||!/^[0-9a-f]{64}$/.test(owner))fail(400,'invalid-request')
  db.prepare('INSERT OR IGNORE INTO lab_batch_spaces(owner,ref) VALUES(?,?)').run(owner,randomUUID())
  return db.prepare('SELECT ref FROM lab_batch_spaces WHERE owner=?').get(owner).ref
 }
 // Explicit owner-scoped synthetic history. No supplier refresh, prompt, user data,
 // foreign app receipt, fixture bytes or current price is returned.
 function history(owner,groups,allowedKinds=configured){
  if(typeof owner!=='string'||!Array.isArray(groups)||!groups.length||groups.length>8||!groups.every(group)||!Array.isArray(allowedKinds)||!allowedKinds.length||allowedKinds.length>2||!allowedKinds.every(k=>configured.includes(k)))fail(400,'invalid-request')
  return db.prepare('SELECT * FROM lab_tasks WHERE owner=? AND grp IN ('+groups.map(()=>'?').join(',')+') AND media_kind IN ('+allowedKinds.map(()=>'?').join(',')+') ORDER BY created DESC, op DESC LIMIT 40').all(owner,...groups,...allowedKinds).map(publicTask)
 }
 return {create,get,cancel,result,batchSpace,history,kinds:()=>[...configured],close:()=>{if(!closed){closed=true;clearInterval(timer);db.close()}}}
}
module.exports={createMediaLabStore,LabError}

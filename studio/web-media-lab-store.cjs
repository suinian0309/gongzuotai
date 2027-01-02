'use strict'
const {DatabaseSync}=require('node:sqlite'),{createHash}=require('node:crypto')
const LIMIT=4*1024*1024
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(v)
const group=v=>Number.isSafeInteger(v)&&v>0
const scenarios=['success','failure','unknown']
class LabError extends Error{constructor(status,state){super(state);this.status=status;this.state=state}}
const fail=(n,s)=>{throw new LabError(n,s)}
function createMediaLabStore({filename,fixtureBytes,queueMs=2500,runMs=2500}={}){
 if(typeof filename!=='string'||!filename||!Buffer.isBuffer(fixtureBytes)||fixtureBytes.length<16||fixtureBytes.length>LIMIT||fixtureBytes.toString('ascii',4,8)!=='ftyp'||![queueMs,runMs].every(v=>Number.isInteger(v)&&v>=300&&v<=60000))throw Error('Invalid synthetic media store and fixture')
 // ONLY the explicitly supplied, operator-created test fixture is returned.
 const bytes=Buffer.from(fixtureBytes),sha=createHash('sha256').update(bytes).digest('hex')
 const db=new DatabaseSync(filename)
 db.exec("PRAGMA journal_mode=WAL; PRAGMA busy_timeout=500; CREATE TABLE IF NOT EXISTS lab_tasks(owner TEXT NOT NULL, op TEXT NOT NULL, grp INTEGER NOT NULL, scenario TEXT NOT NULL, state TEXT NOT NULL, created INTEGER NOT NULL, updated INTEGER NOT NULL, start_at INTEGER NOT NULL, finish_at INTEGER NOT NULL, fixture_sha TEXT NOT NULL, PRIMARY KEY(owner,op))")
 const publicTask=r=>({operationId:r.op,groupId:r.grp,scenario:r.scenario,state:r.state,createdAt:r.created,updatedAt:r.updated,resultAvailable:r.state==='completed'&&r.fixture_sha===sha,kind:'synthetic-local',model:'synthetic-fixed-video',seconds:15,resolution:'720p',automaticRetry:false})
 const row=(owner,op,g)=>{const r=db.prepare('SELECT * FROM lab_tasks WHERE owner=? AND op=? AND grp=?').get(owner,op,g);if(!r)fail(404,'not-found');return r}
 function advance(now=Date.now()){
  // Internal deterministic provider mock; never triggered by a receipt GET.
  // Due times are durable, so restarting observes the same job, without re-creating.
  db.exec('BEGIN IMMEDIATE')
  try{
   db.prepare("UPDATE lab_tasks SET state='running',updated=start_at WHERE state='queued' AND start_at<=?").run(now)
   db.prepare("UPDATE lab_tasks SET state=CASE scenario WHEN 'success' THEN 'completed' WHEN 'failure' THEN 'failed' ELSE 'unknown' END,updated=finish_at WHERE state='running' AND finish_at<=?").run(now)
   db.exec('COMMIT')
  }catch(e){db.exec('ROLLBACK');throw e}
 }
 let closed=false
 const timer=setInterval(()=>{if(!closed){try{advance()}catch{/* unavailable; do not invent a result */}}},100);timer.unref()
 function create(owner,{operationId,groupId,scenario}){
  if(typeof owner!=='string'||!uuid(operationId)||!group(groupId)||!scenarios.includes(scenario))fail(400,'invalid-request')
  const now=Date.now()
  db.exec('BEGIN IMMEDIATE')
  try{
   if(db.prepare('SELECT 1 FROM lab_tasks WHERE owner=? AND op=?').get(owner,operationId))fail(409,'original-operation-exists')
   if(db.prepare('SELECT COUNT(*) c FROM lab_tasks WHERE owner=?').get(owner).c>=40)fail(429,'lab-limit')
   db.prepare("INSERT INTO lab_tasks(owner,op,grp,scenario,state,created,updated,start_at,finish_at,fixture_sha) VALUES(?,?,?,?, 'queued',?,?,?,?,?)").run(owner,operationId,groupId,scenario,now,now,now+queueMs,now+queueMs+runMs,sha)
   const task=publicTask(row(owner,operationId,groupId));db.exec('COMMIT');return task
  }catch(e){db.exec('ROLLBACK');throw e}
 }
 function get(owner,operationId,groupId){return publicTask(row(owner,operationId,groupId))}
 function cancel(owner,operationId,groupId){
  db.exec('BEGIN IMMEDIATE')
  try{
   const r=row(owner,operationId,groupId)
   if(!['queued','running'].includes(r.state))fail(409,'not-cancellable')
   db.prepare("UPDATE lab_tasks SET state='cancelled', updated=? WHERE owner=? AND op=? AND grp=? AND state IN ('queued','running')").run(Date.now(),owner,operationId,groupId)
   const out=publicTask(row(owner,operationId,groupId));db.exec('COMMIT');return out
  }catch(e){db.exec('ROLLBACK');throw e}
 }
 function result(owner,operationId,groupId){
  const r=row(owner,operationId,groupId);if(r.state!=='completed')fail(409,'result-unavailable')
  if(r.fixture_sha!==sha)fail(409,'result-unavailable') // never silently swap bytes after restart
  return {bytes:Buffer.from(bytes),sha}
 }
 return {create,get,cancel,result,close:()=>{if(!closed){closed=true;clearInterval(timer);db.close()}}}
}
module.exports={createMediaLabStore,LabError}

'use strict'
// User-owned Web project snapshots; not a workspace dump, payment or execution queue.
// Load SQLite only when an operator enables the archive store.
const {isAbsolute}=require('node:path')
class ProjectError extends Error {constructor(status,state){super(state);this.status=status;this.state=state}}
const deny=(code,msg)=>{throw new ProjectError(code,msg)}
const idOK=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(id)
const num=n=>Number.isSafeInteger(n)&&n>=0
const familyOK=f=>f==='workshop'||f==='canvas'
const inFamily=(kind,f)=>f==='canvas'?kind==='canvas':kind!=='canvas'
const canvasMax=1024*1024
function ownerKey(b){
 const vals=[b.environment,b.region,b.tenantId,b.issuer,b.clientId,b.subject]
 if(vals.some(s=>typeof s!=='string'||!s||s.length>512))throw Error('Invalid trusted owner binding')
 // Session and group can change while this authenticated user remains the same.
 return JSON.stringify(vals)
}
function createProjectStore({filename,validateArchive,maxBytesPerOwner=64*1024*1024,maxProjects=80,maxVersions=100}={}){
 if(typeof filename!=='string'||!isAbsolute(filename)||typeof validateArchive!=='function'||![maxBytesPerOwner,maxProjects,maxVersions].every(x=>num(x)&&x>0))throw Error('Explicit private database file, archive validator and limits required')
 const {DatabaseSync}=require('node:sqlite');const db=new DatabaseSync(filename)
 db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=1500;
 CREATE TABLE IF NOT EXISTS studio_project_versions_v1(owner TEXT NOT NULL, project TEXT NOT NULL, revision INTEGER NOT NULL, saved INTEGER NOT NULL,
 title TEXT NOT NULL, kind TEXT NOT NULL, bytes INTEGER NOT NULL, archive TEXT NOT NULL, PRIMARY KEY(owner,project,revision)) WITHOUT ROWID;`)
 const q=sql=>db.prepare(sql),meta='project AS id,revision,saved AS updatedAt,title,kind AS type,bytes'
 const latest=q('SELECT '+meta+' FROM studio_project_versions_v1 WHERE owner=? AND project=? ORDER BY revision DESC LIMIT 1')
 const list=q('SELECT '+meta+' FROM studio_project_versions_v1 v WHERE owner=? AND NOT EXISTS (SELECT 1 FROM studio_project_versions_v1 n WHERE n.owner=v.owner AND n.project=v.project AND n.revision>v.revision) ORDER BY saved DESC,project')
 const versions=q('SELECT '+meta+' FROM studio_project_versions_v1 WHERE owner=? AND project=? ORDER BY revision DESC')
 const read=q('SELECT archive,kind FROM studio_project_versions_v1 WHERE owner=? AND project=? AND revision=?')
 const usage=q('SELECT COALESCE(SUM(bytes),0) AS total, COUNT(DISTINCT project) AS projects FROM studio_project_versions_v1 WHERE owner=?')
 const insert=q('INSERT INTO studio_project_versions_v1(owner,project,revision,saved,title,kind,bytes,archive) VALUES(?,?,?,?,?,?,?,?)')
 return {
  list(b,family='workshop'){if(!familyOK(family))deny(400,'invalid-request');return list.all(ownerKey(b)).filter(p=>inFamily(p.type,family))},
  versions(b,id,family='workshop'){if(!idOK(id)||!familyOK(family))deny(400,'invalid-request');const rows=versions.all(ownerKey(b),id);if(!rows.length||rows.some(p=>!inFamily(p.type,family)))deny(404,'not-found');return rows},
  read(b,id,rev,family='workshop'){if(!idOK(id)||!num(rev)||rev<1||!familyOK(family))deny(400,'invalid-request');const row=read.get(ownerKey(b),id,rev);if(!row||!inFamily(row.kind,family))deny(404,'not-found');return row.archive},
  save(b,id,baseRevision,raw,family='workshop'){
   if(!idOK(id)||!num(baseRevision)||typeof raw!=='string'||!raw.length||!familyOK(family))deny(400,'invalid-request')
   if(Buffer.byteLength(raw)>(family==='canvas'?canvasMax:24*1024*1024))deny(413,'too-large')
   let archive;try{archive=validateArchive(raw)}catch{deny(422,'invalid-archive')}
   if(!archive||archive.format!=='kejicode.studio.project'||archive.version!==1||archive.project.id!==id||!inFamily(archive.project.type,family))deny(422,'invalid-archive')
   const data=JSON.stringify(archive),bytes=Buffer.byteLength(data),owner=ownerKey(b)
   db.exec('BEGIN IMMEDIATE')
   try{
    const current=latest.get(owner,id),head=current?.revision||0
    if(current&&!inFamily(current.type,family))deny(409,'revision-conflict')
    // A lost response can be safely reconciled by rereading. Exact replay is
    // idempotent, but a stale different archive can never overwrite the head.
    if(current&&(head===baseRevision||head===baseRevision+1)&&read.get(owner,id,head).archive===data){db.exec('COMMIT');return {changed:false,project:current}}
    if(baseRevision!==head)deny(409,'revision-conflict')
    const tally=usage.get(owner)
    if(head>=maxVersions||!head&&tally.projects>=maxProjects||bytes+tally.total>maxBytesPerOwner)deny(507,'capacity-reached')
    insert.run(owner,id,head+1,Date.now(),archive.project.title,archive.project.type,bytes,data)
    const saved=latest.get(owner,id);db.exec('COMMIT');return {changed:true,project:saved}
   }catch(e){db.exec('ROLLBACK');throw e}
  },
  close:()=>db.close()
 }
}
module.exports={ProjectError,createProjectStore,idOK,ownerKey}

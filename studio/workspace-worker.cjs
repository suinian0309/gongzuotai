// Only the main process selects the database path. This worker does no network I/O.
'use strict'
const {parentPort,workerData}=require('node:worker_threads')
const {mkdirSync}=require('node:fs')
const {join}=require('node:path')
const {DatabaseSync}=require('node:sqlite')
const {StudioWorkspaceRepository,StudioWorkspaceConflictError,StudioWorkspaceValidationError}=require('./workspace-repository.cjs')
let db,repo
function open(){
  if(repo)return repo
  mkdirSync(workerData.directory,{recursive:true})
  const candidate=new DatabaseSync(join(workerData.directory,'workspace.sqlite3'))
  try{
    candidate.exec('PRAGMA busy_timeout=3000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA trusted_schema=OFF;')
    const instance=new StudioWorkspaceRepository({
      exec:sql=>candidate.exec(sql), prepare:sql=>candidate.prepare(sql),
      transaction:fn=>({immediate:()=>{
        candidate.exec('BEGIN IMMEDIATE')
        try{const value=fn();candidate.exec('COMMIT');return value}
        catch(error){if(candidate.isTransaction)candidate.exec('ROLLBACK');throw error}
      }})
    })
    // Refuse to overwrite an unreadable existing record, even on first save.
    instance.get()
    db=candidate;repo=instance
    return repo
  }catch(error){candidate.close();throw error}
}
parentPort.on('message',msg=>{
  const {id,op}=msg
  try{
    if(op==='close'){if(db)db.close();parentPort.postMessage({id,ok:true});parentPort.close();return}
    let result
    if(op==='get')result=open().get()
    else if(op==='save')result=open().save(msg.revision,msg.workspace)
    else throw Error('operation')
    parentPort.postMessage({id,ok:true,result})
  }catch(error){
    const message=error instanceof StudioWorkspaceConflictError||error instanceof StudioWorkspaceValidationError
      ?error.message:'本机工作区无法读取或保存，请检查磁盘空间与访问权限；未自动覆盖或重试。'
    parentPort.postMessage({id,ok:false,message})
  }
})

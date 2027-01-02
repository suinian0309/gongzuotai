// Narrow renderer capability. File selection, database access and recovery
// policy belong to the Host, never to the untrusted editor data.
'use strict'
const {Worker}=require('node:worker_threads')
const {join}=require('node:path')
const unavailable='本机工作区未就绪，请保留草稿并重新打开。'
function createWorkspaceHost(directory){
  let worker,seq=0,closing=false,closePromise
  const pending=new Map()
  function fail(){
    for(const entry of pending.values())entry.reject(Error(unavailable))
    pending.clear()
  }
  function start(){
    if(worker)return worker
    const active=new Worker(join(__dirname,'workspace-worker.cjs'),{workerData:{directory}})
    worker=active
    active.on('message',msg=>{
      const entry=pending.get(msg.id);if(!entry)return
      pending.delete(msg.id)
      if(msg.ok)entry.resolve(msg.result);else entry.reject(Error(msg.message||unavailable))
    })
    active.on('error',()=>{if(worker===active){closing=true;fail()}})
    active.on('exit',()=>{if(worker===active){closing=true;worker=undefined;fail()}})
    return active
  }
  function dispatch(msg){
    return new Promise((resolve,reject)=>{
      let id
      try{
        const active=start();id=++seq;pending.set(id,{resolve,reject})
        active.postMessage({...msg,id})
      }catch{if(id)pending.delete(id);reject(Error(unavailable))}
    })
  }
  function request(op,revision,workspace){
    if(closing)return Promise.reject(Error(unavailable))
    if(pending.size>=2)return Promise.reject(Error('本机存储正忙，请保留草稿。'))
    if(op==='get')return dispatch({op})
    if(op!=='save'||!Number.isSafeInteger(revision)||revision<0||revision>=Number.MAX_SAFE_INTEGER||!workspace||typeof workspace!=='object'||Array.isArray(workspace))
      return Promise.reject(Error('无效的工作区或修订版本。'))
    return dispatch({op,revision,workspace})
  }
  function close(){
    if(closePromise)return closePromise
    closing=true
    if(!worker)return Promise.resolve()
    const active=worker
    // Messages are FIFO: drain outstanding writes before closing. Even if
    // a broken worker hangs, no writes are replayed on restart.
    closePromise=new Promise(resolve=>{
      const finish=()=>{clearTimeout(timer);resolve()}
      const timer=setTimeout(()=>{void active.terminate().finally(finish)},5000)
      dispatch({op:'close'}).then(finish,finish)
    })
    return closePromise
  }
  return {request,close}
}
function registerWorkspaceIpc({ipcMain,win,origin,directory}){
  const host=createWorkspaceHost(directory)
  const trusted=e=>!win.isDestroyed()&&e.sender===win.webContents&&!!e.senderFrame&&
    e.senderFrame===win.webContents.mainFrame&&e.senderFrame.url===origin
  for(const op of ['get','save']){
    ipcMain.handle('studio:workspace-'+op,(e,...args)=>{
      if(!trusted(e))throw Error('无效来源')
      return host.request(op,...args)
    })
  }
  return host.close
}
module.exports={createWorkspaceHost,registerWorkspaceIpc}

// node studio/tests/windows-sqlite-boundaries.cjs <staged resources/app>
'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs'),os=require('node:os'),{join,resolve}=require('node:path')
const {DatabaseSync}=require('node:sqlite')
const {createWorkspaceHost,registerWorkspaceIpc}=require(join(resolve(process.argv[2]),'workspace-desktop.cjs'))
async function run(){
  const scratch=fs.mkdtempSync(join(os.tmpdir(),'studio-host-cas-')),dir=join(scratch,'working')
  const handles=new Set()
  const open=(where=dir)=>{const h=createWorkspaceHost(where);handles.add(h.close);return h}
  try{
    const handlers=new Map(),frame={url:'file:///sample/index.html'},web={mainFrame:frame},win={isDestroyed:()=>false,webContents:web}
    const stop=registerWorkspaceIpc({ipcMain:{handle:(n,fn)=>handlers.set(n,fn)},win,origin:frame.url,directory:join(scratch,'untrusted')});handles.add(stop)
    assert.deepEqual([...handlers.keys()],['studio:workspace-get','studio:workspace-save'])
    for(const e of [{sender:{},senderFrame:frame},{sender:web,senderFrame:{url:frame.url}},{sender:web,senderFrame:null}]){
      assert.throws(()=>handlers.get('studio:workspace-get')(e),/无效来源/)
    }
    frame.url='about:blank';assert.throws(()=>handlers.get('studio:workspace-get')({sender:web,senderFrame:frame}),/无效来源/)
    assert(!fs.existsSync(join(scratch,'untrusted')))
    const a=open(),b=open()
    const empty=await a.request('get');assert.equal(empty.revision,0)
    const draft=source=>({...empty.workspace,works:[{id:'book-1',kind:3,createdAt:1,prompt:'原稿',source}]})
    const writes=await Promise.allSettled([a.request('save',0,draft('版本甲')),b.request('save',0,draft('版本乙'))])
    assert.equal(writes.filter(x=>x.status==='fulfilled').length,1)
    assert.match(writes.find(x=>x.status==='rejected').reason.message,/另一客户端/)
    const committed=await a.request('get');assert.equal(committed.revision,1)
    const identical=await Promise.all([a.request('save',1,{...committed.workspace,batchQueue:[]}),b.request('save',0,committed.workspace)])
    assert.deepEqual(identical,[committed,committed])
    await assert.rejects(b.request('save',2,committed.workspace),/另一客户端/)
    await assert.rejects(a.request('save',1,{...committed.workspace,credential:'synthetic-placeholder'}),/凭证/)
    await assert.rejects(a.request('save',1,{...committed.workspace,projects:[{id:'incomplete'}]}))
    assert.deepEqual(await b.request('get'),committed)
    const isolated=open(join(scratch,'second-profile'));assert.equal((await isolated.request('get')).revision,0)
    const inFlight=a.request('save',1,draft('关闭应用时的草稿'));const draining=a.close()
    assert.equal((await inFlight).revision,2);await draining;await b.close()
    assert.equal((await open().request('get')).workspace.works[0].source,'关闭应用时的草稿')
    const broken=join(scratch,'corrupt')
    const c=open(broken);await c.request('save',0,draft('损坏前'))
    const path=join(broken,'workspace.sqlite3')
    const db=new DatabaseSync(path)
    db.prepare('UPDATE studio_workspace_snapshot SET snapshot_json=?').run('broken fixture');db.close()
    await assert.rejects(c.request('save',1,draft('已有连接也不得覆盖')),/损坏/);await c.close()
    const bad=open(broken)
    await assert.rejects(bad.request('get'),/损坏/);await assert.rejects(bad.request('save',1,draft('不得覆盖')),/损坏/);await bad.close()
    const saved=new DatabaseSync(path);try{assert.equal(saved.prepare('SELECT revision,snapshot_json FROM studio_workspace_snapshot').get().snapshot_json,'broken fixture')}
    finally{saved.close()}
    console.log('PASS origin + main-frame isolation, double writer CAS + idempotency, schema/secrets rejection, separate profiles, quit drain, corruption preservation')
  }finally{
    await Promise.allSettled([...handles].map(close=>close()))
    fs.rmSync(scratch,{recursive:true,force:true,maxRetries:5,retryDelay:100})
  }
}
run().catch(e=>{console.error(e);process.exitCode=1})

'use strict'
// An isolated B-shaped fixture over real loopback HTTP. Never contact a deployed site.
const {test}=require('node:test'),assert=require('node:assert/strict'),http=require('node:http'),{createHash}=require('node:crypto')
const {registerAccountIpc}=require('../account-desktop.cjs')
const B='https://test.kejicode.cn',BASE='/api/v1/app-oauth/',model='fixture/video 1',token='aat.'+'x'.repeat(43)
const scopeFor=level=>['profile','balance:read','usage:read',...(level==='profile'?[]:['models:read']),...(['specs','quote','tasks'].includes(level)?['media:read']:[]),...(level==='quote'?['media:quote']:[]),...(level==='tasks'?['media:tasks:read']:[])].join(' ')
function fixture(){
 let scope,challenge,base,seen=[],bad=false,open=0,taskMode='review'
 const server=http.createServer(async(req,res)=>{
   const u=new URL(req.url,'http://127.0.0.1')
   const reply=(v,status=200)=>{res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(v))}
   const data=v=>reply({code:0,data:v})
   try{
    seen.push([req.method,u.pathname]);const text=[];for await(const c of req)text.push(c)
    if(u.pathname===BASE+'token'){
     const f=new URLSearchParams(Buffer.concat(text).toString());assert.equal(f.get('code'),'synthetic-test-code');assert.equal(createHash('sha256').update(f.get('code_verifier')).digest('base64url'),challenge)
     return reply({access_token:token,scope,expires_in:300,token_type:'bearer'})
    }
    if(u.pathname===BASE+'revoke')return reply({})
    assert.equal(req.headers.authorization,'Bearer '+token);assert.equal(req.method,'GET')
    if(u.pathname===BASE+'me')return data({issuer:B,client_id:'gongzuotai',sub:'synthetic',status:'active',name:'测试账户'})
    if(u.pathname===BASE+'usage')return data({billing_mode:'wallet',currency:'USD',balance:'0.00',requests:0,app_actual_cost:'0'})
    if(u.pathname===BASE+'groups')return data({groups:[{id:7,name:'合成视频组',default:true,protocol:'openai_responses',billing_mode:'wallet'}],model_catalog_path:'/v1/models',group_header:'X-KejiCode-Group',media_read:true,media_spec_path:BASE+'media-specs',media_quote:true,media_quote_path:BASE+'media-quote',media_tasks:taskMode!=='no-binding',media_task_path:BASE+'media-task'})
    assert.equal(req.headers['x-kejicode-group'],'7')
    if(u.pathname==='/v1/models')return reply({object:'list',data:[{id:model}]})
    if(u.pathname===BASE+'media-task'){
     assert.equal(scope,scopeFor('tasks'));assert.deepEqual([...u.searchParams.keys()],['operation_id'])
     const op=u.searchParams.get('operation_id');assert.equal(op,'00000000-0000-4000-8000-000000000001')
     if(['404','403','409','401'].includes(taskMode))return reply({},Number(taskMode))
     return data({operation_id:taskMode==='wrong-echo'?'00000000-0000-4000-8000-000000000099':op,task_id:'video_proxy_00000000-0000-4000-8000-000000000002',
       model:'doubao-seedance-2.0-fast',seconds:15,resolution:'720p',precharged_amount:'3.25000000',state:taskMode==='refunded'?'refunded':'review',
       status:taskMode==='refunded'?'failed':'submitted',created_at:'2027-01-02T02:00:00Z',automatic_retry:false,
       prompt:'fixture-private-prompt',content_url:'https://fixture.invalid',purchase_cost:'0.10',upstream_id:'fixture-private-id'})
    }
    assert.equal(u.searchParams.get('model'),model)
    if(u.pathname===BASE+'media-specs')return data({group_id:7,model,media_type:'video',min_seconds:4,max_seconds:30,step_seconds:2,resolution:'720p',explicit_resolution_required:true,pricing_unit:'per_clip',submission_authorized:false})
    if(u.pathname===BASE+'media-quote')return data({group_id:7,model,seconds:bad?18:Number(u.searchParams.get('seconds')),resolution:u.searchParams.get('resolution'),currency:'USD',amount:'2.34000000',pricing_unit:'per_clip',snapshot_only:true,requires_confirmation:true,submission_authorized:false,quoted_at:'2027-01-02T02:00:00Z'})
    reply({},404)
   }catch{reply({},400)}
 })
 const real=global.fetch
 return {seen,setTaskMode:m=>{taskMode=m},getOpen:()=>open,changeEcho:()=>{bad=true},
 async start(){await new Promise(r=>server.listen(0,'127.0.0.1',r));base='http://127.0.0.1:'+server.address().port
  global.fetch=(url,opts)=>{const u=new URL(url);assert.equal(u.origin,B);return real(base+u.pathname+u.search,opts)}},
 async browser(url){open++;const u=new URL(url);assert.equal(u.origin,B);assert.equal(u.pathname,'/app-oauth/authorize');scope=u.searchParams.get('scope');challenge=u.searchParams.get('code_challenge');const cb=new URL(u.searchParams.get('redirect_uri'));assert.equal(cb.origin,'http://127.0.0.1:48151');cb.searchParams.set('state',u.searchParams.get('state'));cb.searchParams.set('code','synthetic-test-code');await real(cb)},
 async stop(){global.fetch=real;server.closeAllConnections();await new Promise(r=>server.close(r))},scope:()=>scope}
}
test('desktop account → authorized group/model → specs → no-charge quote and explicit reconsent',async()=>{
 const f=fixture();await f.start()
 const handlers=new Map(),origin='file:///studio-catalog-test.html',frame={url:origin},wc={mainFrame:frame},event={sender:wc,senderFrame:frame}
 const dispose=registerAccountIpc({ipcMain:{handle:(n,h)=>handlers.set(n,h),removeHandler:n=>handlers.delete(n)},win:{webContents:wc},origin,shell:{openExternal:f.browser}})
 const call=(n,v)=>handlers.get('studio:account-'+n)(event,v),catalog=v=>call('catalog',v),g={kind:'groups'},m={kind:'models',groupId:7},s={kind:'spec',groupId:7,model},q={...s,kind:'quote',seconds:12,resolution:'720p'}
 try{
  const p=await call('login');assert.equal(p.catalogAccess,'profile');assert.equal(f.scope(),scopeFor('profile'));await assert.rejects(catalog(g));await assert.rejects(call('login','quote'),/退出/);assert.equal(f.getOpen(),1);await call('logout')
  for(const level of ['catalog','specs','quote']){
   const p=await call('login',level);assert.equal(p.catalogAccess,level);assert.equal(f.scope(),scopeFor(level))
   const groups=await catalog(g);assert.equal(groups.canQuote,level==='quote');assert.equal(groups.groups[0].id,7);assert.deepEqual(await catalog(m),{models:[model]})
   if(level==='catalog')await assert.rejects(catalog(s),/规格权限/)
   else {const spec=await catalog(s);assert.equal(spec.stepSeconds,2)
    if(level==='specs')await assert.rejects(catalog(q),/报价权限/)
    else {assert.deepEqual(await catalog(q),{amount:'2.34000000',currency:'USD',quotedAt:'2027-01-02T02:00:00Z'});const count=f.seen.length;await assert.rejects(catalog({...q,seconds:5}),/规格/);assert.equal(f.seen.length,count);f.changeEcho();await assert.rejects(catalog(q),/约定/)}
   }
   await call('logout');await assert.rejects(catalog(g))
  }
  assert.equal(f.seen.filter(([verb,path])=>verb!=='GET'&&!['token','revoke'].includes(path.slice(BASE.length))).length,0)
 }finally{dispose();await f.stop()}
})
test('separate task read consent, existing group only, local accounting projection, no binding/order and revoked session',async()=>{
 const f=fixture();await f.start()
 const handlers=new Map(),origin='file:///studio-task-receipt-test.html',frame={url:origin},wc={mainFrame:frame},event={sender:wc,senderFrame:frame}
 const dispose=registerAccountIpc({ipcMain:{handle:(n,h)=>handlers.set(n,h),removeHandler:n=>handlers.delete(n)},win:{webContents:wc},origin,shell:{openExternal:f.browser}})
 const call=(n,v)=>handlers.get('studio:account-'+n)(event,v),catalog=v=>call('catalog',v),g={kind:'groups'},operationId='00000000-0000-4000-8000-000000000001',q={kind:'task',groupId:7,operationId},pause=()=>new Promise(r=>setTimeout(r,1050))
 const count=()=>f.seen.filter(([,p])=>p===BASE+'media-task').length
 try{
  await call('login','quote');assert.equal((await catalog(g)).canTasks,false);await assert.rejects(catalog(q),/未开放/);await assert.rejects(call('login','tasks'),/退出/);assert.equal(count(),0);await call('logout')
  await call('login','tasks');assert.equal(f.scope(),scopeFor('tasks'));assert(!f.scope().includes('media:invoke'));assert(!f.scope().includes('media:quote'))
  f.setTaskMode('no-binding');assert.equal((await catalog(g)).canTasks,false);await assert.rejects(catalog(q),/未开放/);assert.equal(count(),0)
  f.setTaskMode('review');const groups=await catalog(g);assert.equal(groups.canTasks,true);assert.equal(groups.canQuote,false)
  await assert.rejects(catalog({...q,groupId:99}),/授权分组/);await assert.rejects(catalog({...q,operationId:'video_proxy_'+operationId}),/UUIDv4/);await assert.rejects(catalog({...q,operationId:'00000000-0000-5000-8000-000000000001'}),/UUIDv4/);await assert.rejects(catalog({...q,extra:'probe'}),/不支持/);assert.equal(count(),0)
  const receipt=await catalog(q);assert.deepEqual(receipt,{operationId,taskId:'video_proxy_00000000-0000-4000-8000-000000000002',model:'doubao-seedance-2.0-fast',seconds:15,resolution:'720p',prechargedAmount:'3.25000000',state:'review',status:'submitted',createdAt:'2027-01-02T02:00:00Z',automaticRetry:false})
  assert.equal(count(),1);await assert.rejects(catalog(q),/每秒最多/);assert.equal(count(),1)
  await pause();f.setTaskMode('refunded');assert.equal((await catalog(q)).state,'refunded')
  for(const [mode,pattern] of [['404',/HTTP 404/],['409',/HTTP 409/],['403',/HTTP 403/],['wrong-echo',/约定/],['401',/HTTP 401/]]){
    await pause();f.setTaskMode(mode);await assert.rejects(catalog(q),pattern)
  }
  const before=count();await assert.rejects(catalog(q));assert.equal(count(),before);assert.equal((await call('profile')).signedIn,false)
  assert.equal(f.seen.filter(([method,p])=>method!=='GET'&&!['token','revoke'].includes(p.slice(BASE.length))).length,0)
  assert.equal(f.seen.some(([,p])=>p==='/v1/videos'),false)
 }finally{dispose();await f.stop()}
})

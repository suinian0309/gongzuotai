'use strict'
// Disposable TLS fixture. No actual OAuth, real Key, supplier, wallet or task
// creation. The fixture models ONLY existing same-Web-operation ownership.
const https=require('node:https'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{execFileSync}=require('node:child_process'),{randomUUID,randomBytes}=require('node:crypto')
const {createWebAccountRoutes,webSession}=require('../web-account-routes.cjs')
const {createSub2ApiWebReceiptReader}=require('../sub2api-web-receipt-reader.cjs')
const scopes=['profile','models:read','media:read','media:tasks:read'],catalogScopes=['profile','models:read','media:read','media:quote']
async function receiptFixture({webRoot,timeoutMs=1500}={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'studio-receipt-tls-')),k=path.join(dir,'leaf.key'),c=path.join(dir,'leaf.crt'),caPath=path.join(dir,'ca.crt'),caKey=path.join(dir,'ca.key'),csr=path.join(dir,'leaf.csr'),ext=path.join(dir,'ext')
 const run=(...a)=>execFileSync('openssl',a,{stdio:'ignore'})
 run('req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=Disposable Studio receipt CA','-addext','basicConstraints=critical,CA:TRUE','-keyout',caKey,'-out',caPath)
 run('req','-new','-newkey','rsa:2048','-nodes','-subj','/CN=Studio loopback receipt fixture','-keyout',k,'-out',csr)
 fs.writeFileSync(ext,'subjectAltName=IP:127.0.0.1,DNS:localhost\nextendedKeyUsage=serverAuth\nbasicConstraints=critical,CA:FALSE\n');run('x509','-req','-in',csr,'-CA',caPath,'-CAkey',caKey,'-CAcreateserial','-days','1','-extfile',ext,'-out',c)
 const ca=fs.readFileSync(caPath),cert={key:fs.readFileSync(k),cert:fs.readFileSync(c)},servers=[]
 async function listen(fn,hostname){const server=https.createServer(cert,(req,res)=>{Promise.resolve(fn(req,res)).catch(()=>{if(!res.headersSent)res.writeHead(500);res.end()})});await new Promise((ok,err)=>server.listen(0,'127.0.0.1',ok).once('error',err));servers.push(server);return 'https://'+hostname+':'+server.address().port}
 const state={mode:'closed',fault:'',active:true,taskReads:0,meReads:0,groupReads:0,catalogReads:0,other:0,wrong:0,posts:0,seen:[]},grants=new Map(),byToken=new Map(),tasks=[]
 const envelope=data=>({code:0,message:'success',data})
 const send=(r,n,d)=>r.writeHead(n,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}).end(JSON.stringify(d))
 const operationA=randomUUID(),operationB=randomUUID(),desktopOperation=randomUUID(),created=new Date().toISOString()
 function group(b,receipt){return {groups:[{id:b.groupId,name:'合成原组 '+b.groupId,default:true,protocol:'openai_responses',billing_mode:'wallet'}],model_catalog_path:'/v1/models',group_header:'X-KejiCode-Group',media_read:true,media_quote:!receipt,media_invoke:false,media_tasks:receipt,...(receipt?{media_task_path:'/api/v1/app-oauth/media-task'}:{})}}
 const issuer=await listen(async(q,r)=>{
  if(q.method!=='GET'){state.posts++;return send(r,405,{})}
  const url=new URL(q.url,issuer),token=q.headers.authorization?.match(/^Bearer (aat\.[A-Za-z0-9_-]{43})$/)?.[1],g=byToken.get(token)
  if(!g||!g.current||q.headers.cookie||q.headers.origin){state.wrong++;return send(r,401,{error:'invalid_token'})}
  const b=g.binding
  if(url.pathname==='/api/v1/app-oauth/me'&&!url.search&&!q.headers['x-kejicode-group']){
   state.meReads++;return send(r,200,envelope({issuer,client_id:b.clientId,status:'active',sub:state.fault==='wrong-me'?'u_99':b.subject,name:'fixture'}))
  }
  if(url.pathname==='/api/v1/app-oauth/groups'&&!url.search&&!q.headers['x-kejicode-group']){
   state.groupReads++;let d=group(b,true)
   if(state.fault==='no-directory-scope'){d={...d,media_tasks:false};delete d.media_task_path}
   if(state.fault==='wrong-group'){d.groups[0].id=99}
   if(state.fault==='invoke')d.media_invoke=true
   return send(r,200,envelope(d))
  }
  if(url.pathname==='/api/v1/app-oauth/media-task'&&[...url.searchParams.keys()].join()==='operation_id'&&q.headers['x-kejicode-group']===String(b.groupId)){
   state.taskReads++;const op=url.searchParams.get('operation_id');state.seen.push({sub:b.subject,group:b.groupId,operationId:op})
   const original=tasks.find(x=>x.subject===b.subject&&x.app===b.clientId&&x.group===b.groupId&&x.grantRef===g.grantRef&&x.operationId===op)
   if(state.fault==='redirect')return r.writeHead(302,{Location:issuer+'/never-read'}).end()
   if(state.fault==='timeout'){await new Promise(ok=>setTimeout(ok,timeoutMs+500));if(r.destroyed)return}
   if(state.fault==='conflict')return send(r,409,{error:'not_determined',secret:'fixture-private-error'})
   if(!original)return send(r,404,{error:'media_task_not_found',secret:'fixture-private-error'})
   if(state.fault==='revoke-after')g.current=false
   const d={operation_id:state.fault==='mismatch'?randomUUID():op,task_id:'video_proxy_'+op,model:'doubao-seedance-2.0-fast',seconds:15,resolution:'720p',
    precharged_amount:original.amount,state:state.fault==='unknown-state'?'alien_state':original.state,status:original.status,created_at:created,automatic_retry:false,
    provider_task_id:'fixture-provider-private',output_url:'https://fixture.invalid/hidden',prompt:'fixture-private'}
   return send(r,200,envelope(d))
  }
  state.other++;return send(r,404,{})
 },'localhost')
 let routes,open,reader
 const origin=await listen((q,r)=>{
  if(q.url.startsWith('/studio/api/session/'))return (state.mode==='closed'?open:routes)(q,r)
  if(q.method!=='GET'){state.posts++;return send(r,405,{})}
  if(!webRoot)return send(r,404,{})
  const u=new URL(q.url,origin),p=path.resolve(webRoot,'.'+(u.pathname==='/'?'/index.html':u.pathname));if(!p.startsWith(webRoot+path.sep)||!fs.existsSync(p))return send(r,404,{})
  r.writeHead(200,{'Content-Type':({'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml'})[path.extname(p)]||'application/octet-stream'});fs.createReadStream(p).pipe(r)
 },'127.0.0.1')
 const site={origin,issuer,clientId:'studio-media-receipt-fixture-first',region:'fixture-region',tenantId:'fixture-tenant',environment:'b-test',synthetic:true,webReceiptFixture:true,registrationVerified:true,scopes,
  webCatalog:{registered:true,models:true,mediaRead:true,mediaQuote:false,mediaTasks:true}}
 const catalog={...site,clientId:'studio-catalog-fixture',scopes:catalogScopes,webCatalog:{registered:true,models:true,mediaRead:true,mediaQuote:true}}
 const account={...site,clientId:'studio-account-fixture',scopes:['profile','balance:read','usage:read'],webCatalog:undefined}
 const binding=(s,subject,groupId,sessionRef)=>webSession.bindingOf({...s,subject,sessionRef,generation:'one',expiresAt:Date.now()+300000,...(groupId?{groupId,allowedGroupIds:[groupId]}:{})})
 const a=binding(site,'u_11',7,'first'),b=binding(site,'u_12',7,'second'),cat=binding(catalog,'u_11',7,'catalog'),acct=binding(account,'u_11',null,'account')
 for(const v of [a,b]){
  const grantRef=randomUUID(),token='aat.'+randomBytes(32).toString('base64url'),g={binding:v,grantRef,token,syntheticReceiptOnly:true,originatingClientId:site.clientId,originatingGroupId:v.groupId,current:true}
  grants.set(v.sessionRef,g);byToken.set(token,g)
 }
 for(const [v,op,amount,state,status] of [[a,operationA,'0.12345678','review','pending'],[b,operationB,'1.23456789','settled','completed']]){
  tasks.push({subject:v.subject,app:v.clientId,group:v.groupId,grantRef:grants.get(v.sessionRef).grantRef,operationId:op,amount,state,status})
 }
 // Same user and group, but a desktop-created original must remain inaccessible.
 tasks.push({subject:a.subject,app:'gongzuotai',group:7,grantRef:randomUUID(),operationId:desktopOperation,amount:'9.99999999',state:'settled',status:'completed'})
 let selected=a
 const authority={
  async resolveSyntheticReceiptGrant(v){const g=grants.get(v.sessionRef);if(!g)return;const {current,...rest}=g;return rest},
  async isSyntheticReceiptGrantCurrent(ref,v){const x=grants.get(v.sessionRef);return !!x&&x.current&&x.grantRef===ref&&webSession.sameBinding(x.binding,v)}
 }
 reader=createSub2ApiWebReceiptReader({registration:site,authority,ca,timeoutMs})
 const adapter={
  async resolveSession(){return state.active?{state:'authenticated',binding:selected}:{state:'signed-out'}},
  async isSessionCurrent(v){return state.active&&webSession.sameBinding(v,selected)},
  async readProfile(){throw Error('Receipt fixture does not expose account profile')},
  async readCatalog(v,q,opts){
   if(v.clientId===catalog.clientId){state.catalogReads++;if(q.kind!=='groups')throw Error('Catalog fixture is not a receipt grant');return {binding:v,query:q,status:200,response:envelope(group(v,false))}}
   return reader.readCatalog(v,q,opts)
  }
 }
 routes=createWebAccountRoutes({origin,sites:[site,catalog,account],adapter,timeoutMs:11000})
 open=createWebAccountRoutes({origin})
 const request=(suffix,{method='GET',headers={}}={})=>new Promise((resolve,reject)=>{
  const req=https.request(origin+suffix,{method,agent:false,ca,family:4,headers:{Accept:'application/json',...headers}},r=>{let raw='';r.on('data',x=>raw+=x);r.on('end',()=>resolve({status:r.statusCode,raw,body:JSON.parse(raw)}))});req.on('error',reject);req.end()
 })
 return {origin,issuer,ca,caPath,dir,state,site,a,b,cat,acct,authority,operationA,operationB,desktopOperation,request,select(name){selected={a,b,cat,acct}[name];if(!selected)throw Error('Bad fixture session')},reader,
  revoke(v){grants.get(v.sessionRef).current=false},restore(v){grants.get(v.sessionRef).current=true},
  tokens:()=>[...byToken.keys()],close:async()=>{for(const s of servers){s.closeAllConnections();await new Promise(ok=>s.close(ok))}fs.rmSync(dir,{recursive:true,force:true})}}
}
module.exports={receiptFixture}

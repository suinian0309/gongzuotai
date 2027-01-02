'use strict'
// Fixture only: use the actual Web route/contract and production browser bundle.
// No key, Cookie value, upstream transport, creation or cash account.
const assert=require('node:assert/strict')
const {createWebAccountRoutes}=require('../web-account-routes.cjs')
const model='fixture-crossgroup-video'
const receiptOp='11111111-2222-4333-8444-555555555555'
const closed={submission_authorized:false}
function create(origin){
 const site={environment:'b-test',region:'fixture-region',tenantId:'fixture-org',issuer:'https://fixture.invalid',clientId:'fixture-web'}
 const binding={...site,sessionRef:'fixture-session',generation:'one',subject:'u_20',scopes:['profile','models:read','media:read','media:quote','media:tasks:read'],expiresAt:Date.now()+15*60_000,groupId:7,allowedGroupIds:[7,8]}
 const f={active:true,reads:[],delay:0}
 const route=createWebAccountRoutes({origin,sites:[{...site,webCatalog:{registered:true,models:true,mediaRead:true,mediaQuote:true,mediaTasks:true}}],adapter:{
  async resolveSession(){return f.active?{state:'authenticated',binding}:{state:'signed-out'}},async isSessionCurrent(){return f.active},async readProfile(){throw Error('not used')},
  async readCatalog(b,q){f.reads.push({...q});let response
   if(q.kind==='groups')response={code:0,data:{groups:[7,8].map(id=>({id,name:'Fixture group '+id,default:id===7,protocol:'openai_responses',billing_mode:'wallet'})),model_catalog_path:'/v1/models',group_header:'X-KejiCode-Group',media_read:true,media_quote:true,media_invoke:false,media_tasks:true,media_task_path:'/api/v1/app-oauth/media-task'}}
   if(q.kind==='models')response={object:'list',data:[{id:model},{id:'fixture-kind-unknown'}]}
   if(q.kind==='spec')response={code:0,data:{group_id:q.groupId,model:q.modelId,media_type:'video',min_seconds:2,max_seconds:256,step_seconds:2,resolution:'720p',explicit_resolution_required:true,pricing_unit:'per_clip',quote_available:false,...closed}}
   if(q.kind==='quote'){if(f.delay)await new Promise(r=>setTimeout(r,f.delay));response={code:0,data:{group_id:q.groupId,model:q.modelId,seconds:q.seconds,resolution:q.resolution,pricing_unit:'per_clip',amount:q.groupId===7?'0.12345678':'9.87654321',currency:'USD',quoted_at:new Date().toISOString(),snapshot_only:true,requires_confirmation:true,...closed}}}
   if(q.kind==='task'){if(q.groupId!==7||q.operationId!==receiptOp)return {binding:b,query:q,status:404};response={code:0,data:{operation_id:receiptOp,task_id:'video_proxy_'+receiptOp,model:'doubao-seedance-2.0-fast',seconds:15,resolution:'720p',precharged_amount:'0.37500001',state:'review',status:'pending',created_at:new Date().toISOString(),automatic_retry:false,prompt:'private-fixture-omit'}}}
   return {binding:b,query:q,status:200,response}
  }
 }})
 f.routes=(req,res)=>{
  if(req.method==='GET'&&req.url==='/studio/api/session/catalog/status'){
   f.reads.push({kind:'status'});return res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({version:1,environment:'b-test',...(f.active?{state:'granted',expiresAt:binding.expiresAt}:{state:'signed-out'})}))
  }
  return route(req,res)
 }
 return f
}
async function exercise({js,t,click,input,select,page,shot,widthCheck,width,fixture:f,until}){
 f.active=true;f.delay=0;const before=f.reads.length
 const btn=n=>'[...document.querySelectorAll("button")].find(x=>x.textContent.trim().startsWith('+JSON.stringify(n)+'))'
 const out='[aria-label="本站售价快照"]',field='[aria-label="获准片长"]',hasOut=()=>js('Boolean(document.querySelector('+JSON.stringify(out)+'))')
 await t('读取我的授权分组');assert.equal(f.reads.length,before,'page open must not read account catalog')
 await click('读取我的授权分组');await select('已授权分组','7');await t('fixture-kind-unknown')
 await until(()=>js('document.querySelectorAll(".kc-wc-model-card").length===2'),'authorized model cards')
 assert(await js('Array.from(document.querySelectorAll(".kc-wc-model-heading")).every(h=>h.innerText.includes("待核实"))'),'unverified rows must not infer capability from model names')
 const card='.kc-wc-model-card',chooseModel='document.querySelector('+JSON.stringify(card)+').querySelector(".kc-wc-primary").click()'
 await js(chooseModel);await t('描述你的创意')
 await until(()=>js('document.querySelector("[aria-label=待核对模型]")?.value==='+JSON.stringify(model)),'model carried into creator')
 await input('textarea[aria-label=创作提示词]','本机合成草稿，不上传')
 await click('读取其视频规格');await t('256 秒');assert(!await hasOut(),'no quote until requested')
 let count=f.reads.filter(r=>r.kind==='quote').length
 await input(field,'128');await click('查询此规格售价');await t('0.12345678 USD / 条');assert(await js(btn('进入生成确认')+'?.disabled'),'not an order permit')
 assert.equal(f.reads.filter(r=>r.kind==='quote').length,count+1)
 await input(field,'3');assert(!await hasOut());assert(await js(btn('查询此规格售价')+'?.disabled'),'unsupported duration');assert.equal(f.reads.filter(r=>r.kind==='quote').length,count+1)
 await input(field,'6');f.delay=500;await click('查询此规格售价');await input(field,'8');await new Promise(r=>setTimeout(r,550));assert(!await hasOut(),'late reply after parameter change not displayed');f.delay=0
 await select('已授权分组','8');await select('待核对模型',model);await click('读取其视频规格');await input(field,'128');await click('查询此规格售价');await t('9.87654321 USD / 条')
 assert(!await js('document.body.innerText.includes("0.12345678")'),'old group amount not shown');assert(await js('document.querySelector("textarea[aria-label=创作提示词]").value.includes("合成草稿")'))
 await widthCheck();await shot(width+'-group-quote')
 // Throwaway fixture expires at the server. A denied explicit read must clear all private UI.
 f.active=false;await click('查询此规格售价');await t('此浏览器未登录本站。')
 assert(!await hasOut());assert(!await js('document.querySelector("[aria-label=待核对模型]")'));assert(!await js('document.body.innerText.includes("Fixture group")'))
 f.active=true;await page('tasks');await t('已有视频任务 · 账务核对');const start=f.reads.filter(q=>q.kind==='task').length
 await click('读取可查回执的分组');await select('回执原创建分组','7');const operation='input[aria-label=已有操作号]'
 await input(operation,'not-an-operation');assert(await js(btn('手动查询原操作回执')+'?.disabled'));assert.equal(f.reads.filter(q=>q.kind==='task').length,start)
 await input(operation,receiptOp);await click('手动查询原操作回执');await t('0.37500001 USD');await t('本地待核对');assert(!await js('document.body.innerText.includes("private-fixture-omit")'));await widthCheck();await shot(width+'-task-receipt')
 await select('回执原创建分组','8');assert(!await js('document.body.innerText.includes("0.37500001")'));await input(operation,receiptOp)
 await new Promise(r=>setTimeout(r,1050));await click('手动查询原操作回执');await t('不能证明没有产生费用');assert.equal(f.reads.filter(q=>q.kind==='task').length,start+2)
 await click('隐藏任务回执');assert(!await js('document.querySelector("input[aria-label=已有操作号]")'))
 const persisted=await js('JSON.stringify({...localStorage})+JSON.stringify({...sessionStorage})')
 assert(!persisted.includes(receiptOp)&&!persisted.includes('0.37500001')&&!/fixture-crossgroup|Fixture group|0\.12345678|9\.87654321/.test(persisted),'no private catalog/quote persistence')
}
module.exports={create,exercise}

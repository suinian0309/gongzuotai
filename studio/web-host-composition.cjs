'use strict'
// Explicit registered HTTPS Studio route composition. No implicit registration,
// listener, static hosting, redirect discovery, browser Key forwarding, lab,
// provider invocation or payment path. Caller owns TLS server and stores.
const {createWebIdentityRoutes}=require('./web-identity-routes.cjs')
const {createWebAccountRoutes,webSession,webSession:{send}}=require('./web-account-routes.cjs')
const {createWebProjectRoutes,PROJECT_PATH}=require('./web-project-routes.cjs')
const {createWebAssetRoutes,ASSET_PATH}=require('./web-asset-routes.cjs')
const {createSub2ApiWebProvider}=require('./sub2api-web-provider.cjs')
const {siteFingerprint}=require('./web-grant-vault-contract.cjs')
const {fixturePair}=require('./web-identity-fixture-net.cjs')
const {validatePlan,checkAdapterContracts}=require('./web-production-preflight.cjs')
const AUTH=['context','putAttempt','takeAttempt','commitSession','endSession','isSignedIn']
const IDP=['redeem','discard'],ADAPTER=['resolveSession','isSessionCurrent','readProfile','readCatalog','authorizeProjects','authorizeAssets']
const PROJECT=['list','versions','read','save','close'],ASSET=['list','read','save','remove','close']
const VAULT=['get','list','create','compareAndSwap']
const headers=['authorization','x-api-key','api-key','x-user','x-user-id','x-forwarded-user','x-tenant','x-tenant-id','x-session-id','x-kejicode-group','x-group-id','x-region','x-site']
const exact=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k))
const fail=()=>{throw Error('Explicit reviewed HTTPS Studio host configuration is incomplete')}
function freeze(x){if(x&&typeof x==='object'&&!Object.isFrozen(x)){for(const v of Object.values(x))freeze(v);Object.freeze(x)}return x}
function methods(x,keys){if(!x||!keys.every(k=>typeof x[k]==='function'))fail();return Object.freeze(Object.fromEntries(keys.map(k=>[k,x[k].bind(x)])))}
const closedInfo=Object.freeze({version:1,mode:'unregistered',registered:false,productionReady:false,mediaInvoke:false,payment:false,syntheticLabs:false})
const registeredInfo=synthetic=>Object.freeze({version:1,mode:synthetic?'synthetic-https-loopback':'registered-https-read-only-models',registered:true,productionReady:false,mediaInvoke:false,payment:false,syntheticLabs:false})
const loop=x=>x==='127.0.0.1'||x==='::1'||x==='::ffff:127.0.0.1'
const namespace=u=>typeof u==='string'&&(u==='/studio'||u.startsWith('/studio/')||u.startsWith('/studio?'))
const under=(u,p)=>u===p||u.startsWith(p+'/')
const answer=(res,status,state)=>send(res,status,{version:1,state})
/** No configuration is a closed namespace, not a preview authorization. */
function closedHost(){return Object.freeze({status:closedInfo,async handle(req,res){
 if(!namespace(req.url))return false
 if(req.url==='/studio/health'&&req.method==='GET'){send(res,200,closedInfo);return true}
 answer(res,501,'unavailable');return true
}})}
function syntheticRegistration(r){
 if(!r||r.environment!=='b-test'||r.synthetic!==true||r.registrationVerified!==true||r.clientType!=='web'||r.sub2apiClientType!=='web_confidential'||fixturePair(r.origin,r.issuer)!=='loopback'||r.webProjects?.registered!==true||r.webAssets?.registered!==true||r.webCatalog?.registered!==true)fail()
 return r
}
function createStudioWebHost(options){
 if(options===undefined)return closedHost()
 const synthetic=options?.mode==='synthetic-https-loopback'
 const common=['mode','clientSecret','credentialVault','vaultVerified','bindHost','projectStore','assetStore']
 if(synthetic?!exact(options,[...common,'registration','fixtureCA']):options?.mode!=='registered-https'||!exact(options,[...common,'plan']))fail()
 if(typeof options.bindHost!=='function'||options.vaultVerified!==true)fail()
 let plan,r
 if(synthetic){r=freeze(structuredClone(syntheticRegistration(options.registration)));if(!Buffer.isBuffer(options.fixtureCA)||!options.fixtureCA.length)fail()}
 else{
  plan=freeze(structuredClone(options.plan));validatePlan(plan);r=plan.registration
  // Documentation/fixture addresses may lint, but must never be turned into a
  // registered production host. No arbitrary CA or synthetic option is accepted.
  if([r.origin,r.issuer].some(u=>/\.(?:invalid|test|localhost|example)$/.test(new URL(u).hostname)||['example.com','example.org','example.net'].includes(new URL(u).hostname)))fail()
 }
 const vault=options.credentialVault
 if(!vault||vault.version!==1||vault.siteKey!==siteFingerprint(r)||vault.encrypted!==true||vault.syntheticOnly!==synthetic||!VAULT.every(k=>typeof vault[k]==='function'))fail()
 const projectStore=methods(options.projectStore,PROJECT),assetStore=methods(options.assetStore,ASSET)
 // This vetted server provider is constructed here with exactly the supplied
 // encrypted vault, so the identity provider cannot silently choose another one.
 // The constructor verifies vault readability; it sends no issuer requests.
 const provider=createSub2ApiWebProvider({registration:r,clientSecret:options.clientSecret,credentialVault:vault,vaultVerified:true,...(synthetic?{ca:options.fixtureCA}:{})})
 // The separately reviewed host owns durable exact-generation sessions, grant
 // binding/retirement, catalog grants and cleanup outbox. It receives only
 // a server provider object and public registration, not the browser request.
 const host=options.bindHost({registration:r,provider})
 if(!exact(host,['authority','adapter','wrapProvider','reviewed'])||host.reviewed!==true||typeof host.wrapProvider!=='function')fail()
 const authority=methods(host.authority,AUTH),adapter=methods(host.adapter,ADAPTER)
 const identityProvider=methods(host.wrapProvider(provider),IDP)
 if(!synthetic)checkAdapterContracts(plan,{authority,provider:identityProvider,adapter,projectStore,assetStore,credentialVault:vault,vaultVerified:true})
 const identity=createWebIdentityRoutes({registration:r,authority,provider:identityProvider})
 const account=createWebAccountRoutes({origin:r.origin,sites:[r],adapter})
 const projects=createWebProjectRoutes({origin:r.origin,sites:[r],adapter,store:projectStore})
 const assets=createWebAssetRoutes({origin:r.origin,sites:[r],adapter,store:assetStore})
 const origin=webSession.canonicalOrigin(r.origin),status=registeredInfo(synthetic)
 return Object.freeze({status,async handle(req,res){
  const raw=req.url;if(!namespace(raw))return false
  if(req.socket?.encrypted!==true||req.headers.host!==origin.host||headers.some(h=>req.headers[h]!==undefined)||synthetic&&(!loop(req.socket.remoteAddress)||!loop(req.socket.localAddress))){
   answer(res,403,'forbidden');return true
  }
  try{
   if(raw==='/studio/health'&&req.method==='GET'){send(res,200,status);return true}
   if(await identity(req,res))return true
   if(raw.startsWith('/studio/api/session/')){await account(req,res);return true}
   if(under(raw,PROJECT_PATH)){await projects(req,res);return true}
   if(under(raw,ASSET_PATH)){await assets(req,res);return true}
   // The account route owns catalog/spec/quote/receipt (read only). No other
   // namespace falls through to an old relay, lab or arbitrary caller handler.
   answer(res,501,'unavailable');return true
  }catch{if(!res.headersSent&&!res.writableEnded)answer(res,503,'unavailable');else if(!res.writableEnded)res.destroy();return true}
 }})
}
module.exports={createStudioWebHost}

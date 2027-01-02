'use strict'
// Deployment *planning only*: cannot register or contact a real site, load
// arbitrary adapters from disk, open storage, bind sockets or activate media.
const fs=require('node:fs'),path=require('node:path')
const {createWebIdentityRoutes}=require('./web-identity-routes.cjs')
const {createWebAccountRoutes,webSession}=require('./web-account-routes.cjs')
const {createWebProjectRoutes}=require('./web-project-routes.cjs')
const {createWebAssetRoutes}=require('./web-asset-routes.cjs')
const {webCatalogRegistration}=require('./web-catalog-contract.cjs')
const {siteFingerprint,catalogSiteFingerprint}=require('./web-grant-vault-contract.cjs')
const {catalogRegistration}=require('./sub2api-web-catalog-provider.cjs')
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x))
const fail=s=>{throw Error(s)}
const ref=s=>typeof s==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.-]{2,95}$/.test(s)&&!/(?:sk-|aat\.|art_|bearer|password|secret)/i.test(s)
const REFS=['registrationEvidence','identityAuthority','providerGrant','credentialVault','credentialVaultReview','accountAdapter','projectGrant','assetGrant','projectStore','assetStore','quotaAndRetentionPolicy','deletionCutoffPolicy','backupRestoreEvidence','rollbackPlan']
const REG=['environment','region','tenantId','issuer','clientId','clientType','sub2apiClientType','origin','callback','authorizationEndpoint','registrationVerified','scopes','webCatalog','webProjects','webAssets']
const CAT_REFS=['registrationEvidence','catalogAuthority','credentialVault','credentialVaultReview','baseRetirementHookReview','revocationPlan']
const CAT_REG=['environment','region','tenantId','issuer','clientId','clientType','sub2apiClientType','origin','callback','authorizationEndpoint','registrationVerified','scopes','groupId']
const AUTH=['context','putAttempt','takeAttempt','commitSession','endSession','isSignedIn'],PROVIDER=['redeem','discard'],ADAPTER=['resolveSession','isSessionCurrent','readProfile','readCatalog','authorizeProjects','authorizeAssets']
const required=(obj,keys,label)=>{if(!obj||!keys.every(k=>typeof obj[k]==='function'))fail('Missing explicit '+label+' adapter contract')}
const noCall=()=>fail('Preflight must never call a runtime adapter')
const shape=keys=>Object.fromEntries(keys.map(k=>[k,noCall]))
function validatePlan(v){
 const hasCatalog=!!v&&Object.hasOwn(v,'catalog')
 if(!exact(v,['format','version','mode','transport','registration','references','disabled',...(hasCatalog?['catalog']:[])])||v.format!=='kejicode.studio.deployment-plan'||v.version!==1||v.mode!=='production-plan-only'||v.transport!=='direct-https-app')fail('Explicit production-only plan and TLS at application boundary required')
 if(!exact(v.registration,REG))fail('Exact public Web registration descriptor required; no extra fields/credentials')
 const r=v.registration;if(r.environment!=='production'||r.registrationVerified!==true||r.clientType!=='web'||r.sub2apiClientType!=='web_confidential'||r.authorizationEndpoint!==r.issuer+'/app-oauth/authorize'||!webSession.canonicalOrigin(r.origin)||!webSession.canonicalOrigin(r.issuer))fail('Registered HTTPS Web origin and fixed HTTPS issuer required')
 for(const u of [r.origin,r.issuer]){const h=new URL(u).hostname;if(h==='localhost'||!h.includes('.')||/^\d+(?:\.\d+){3}$/.test(h)||h.includes('*'))fail('No loopback, IP or wildcard production origin')}
 if(!exact(r.webProjects,['registered'])||r.webProjects.registered!==true||!exact(r.webAssets,['registered'])||r.webAssets.registered!==true)fail('Independent project and asset grants must both be explicitly registered')
 if(!exact(r.webCatalog,['registered','models','mediaRead','mediaQuote','mediaTasks']))fail('Explicit read-only catalog capability flags required')
 webCatalogRegistration(r.webCatalog,r.clientId)
 if(!exact(v.references,REFS)||!REFS.every(k=>ref(v.references[k])))fail('Opaque verified registration, adapter, storage, protection and recovery evidence references required; do not put credentials in this file')
 if(!exact(v.disabled,['mediaInvoke','payment','syntheticDialogue','syntheticMedia'])||!Object.values(v.disabled).every(x=>x===true))fail('Generation, payment and synthetic labs must remain disabled')
 if(hasCatalog){const c=v.catalog;if(!exact(c,['registration','references'])||!exact(c.registration,CAT_REG)||!exact(c.references,CAT_REFS)||!CAT_REFS.every(k=>ref(c.references[k])))fail('Independent catalog registration and reviewed vault/lifecycle references required')
  const s=catalogRegistration(c.registration);if(s.clientId===r.clientId||['origin','issuer','region','tenantId','environment'].some(k=>s[k]!==r[k]))fail('Catalog authorization must use the same registered site but a separate client, fixed callback and four read-only scopes')
 }
 // Reuse the exact identity/account route constructor validations without calling
 // any adapter. These deliberately non-functional objects never mount a listener.
 createWebIdentityRoutes({registration:r,authority:shape(AUTH),provider:shape(PROVIDER)})
 createWebAccountRoutes({origin:r.origin,sites:[r],adapter:shape(ADAPTER)})
 return {status:'schema-valid-not-ready',catalogDeclared:hasCatalog,origin:'https-registration-declared',productionReady:false,adapterEvidenceVerified:false,networkChecked:false}
}
function checkAdapterContracts(plan,actual){
 validatePlan(plan);const hasCatalog=!!plan.catalog;if(!actual||!exact(actual,['authority','provider','adapter','projectStore','assetStore','credentialVault','vaultVerified',...(hasCatalog?['catalog']:[])]))fail('Provide explicit in-process host contracts; no automatic loading')
 const {authority,provider,adapter,projectStore,assetStore,credentialVault,vaultVerified}=actual,r=plan.registration
 if(vaultVerified!==true||!credentialVault||credentialVault.version!==1||credentialVault.siteKey!==siteFingerprint(r)||credentialVault.encrypted!==true||credentialVault.syntheticOnly!==false)fail('Explicit independently reviewed site-bound encrypted credential vault required')
 required(credentialVault,['get','list','create','compareAndSwap'],'credential vault')
 required(authority,AUTH,'identity authority');required(provider,PROVIDER,'provider grant');required(adapter,ADAPTER,'shared trusted session and independent grants')
 required(projectStore,['list','versions','read','save','close'],'project store');required(assetStore,['list','read','save','remove','close'],'asset store')
 if(hasCatalog){const c=actual.catalog,v=c?.credentialVault;if(!exact(c,['authority','credentialVault','vaultVerified'])||c.vaultVerified!==true||!v||v===credentialVault||v.version!==1||v.siteKey!==catalogSiteFingerprint(plan.catalog.registration)||v.siteKey===credentialVault.siteKey||v.encrypted!==true||v.syntheticOnly!==false)fail('Independent reviewed catalog vault required')
  required(v,['get','list','create','compareAndSwap'],'catalog credential vault');required(c.authority,['identityRoutes','catalogRoutes','retireBase','retryCleanup'],'catalog authority')
 }
 createWebIdentityRoutes({registration:r,authority,provider,catalogEntry:hasCatalog});createWebAccountRoutes({origin:r.origin,sites:[r],adapter})
 createWebProjectRoutes({origin:r.origin,sites:[r],adapter,store:projectStore});createWebAssetRoutes({origin:r.origin,sites:[r],adapter,store:assetStore})
 // A function existing isn't evidence of revocation, origin binding, owner isolation
 // or durable storage. The operator must verify those separately before any deployment.
 return {status:'contract-shape-valid-not-ready',productionReady:false,adapterEvidenceVerified:false,networkChecked:false}
}
if(require.main===module)try{
 const [op,p,...rest]=process.argv.slice(2);if(op!=='check'||rest.length||!p||!path.isAbsolute(p))fail('Usage: check ABS_NON_SECRET_PLAN_JSON')
 const stat=fs.lstatSync(p);if(!stat.isFile()||stat.size>32768)fail('Expected a small regular JSON deployment plan')
 const plan=JSON.parse(fs.readFileSync(p,'utf8'));console.log(JSON.stringify(validatePlan(plan)))
}catch{console.error('Deployment plan rejected. Check exact HTTPS origin/issuer and callback, explicit registration, read/write adapter references, retention/backup/rollback and disabled paid/lab flags. No configuration values are printed.');process.exitCode=2}
module.exports={validatePlan,checkAdapterContracts}

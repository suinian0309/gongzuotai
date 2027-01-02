'use strict'
// Actual project and deterministic media-lab routes; isolated synthetic SQLite and account sessions.
const fs=require('node:fs'),fsp=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),http=require('node:http'),{createRequire}=require('node:module')
const esbuild=createRequire(require.resolve('vite'))('esbuild')
const {createProjectStore}=require('../web-project-store.cjs'),{createWebProjectRoutes}=require('../web-project-routes.cjs')
const {createMediaLabStore}=require('../web-media-lab-store.cjs'),{createMediaLabRoutes}=require('../web-media-lab-routes.cjs')
const {makeFixture,makeImageFixture}=require('./web-media-lab-fixture.cjs')
const root=path.resolve(__dirname,'../../.artifacts/web'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'studio-cross-integrated-')),entry=path.join(dir,'validator.cjs')
esbuild.buildSync({entryPoints:[path.resolve(__dirname,'../../src/studio/ProjectTransfer.ts')],bundle:true,platform:'node',target:'node22',format:'cjs',outfile:entry,logLevel:'silent'})
const projects=createProjectStore({filename:path.join(dir,'synthetic-projects.sqlite'),validateArchive:require(entry).readProjectArchive})
const lab=createMediaLabStore({filename:path.join(dir,'synthetic-lab.sqlite'),fixtureBytes:makeFixture(dir),imageFixtureBytes:makeImageFixture(dir),queueMs:300,runMs:300})
const site={environment:'b-test',region:'fixture',tenantId:'integrated-fixture',issuer:'https://fixture.invalid',clientId:'fixture-web',webProjects:{registered:true},webMediaLab:{registered:true,synthetic:true,mediaKinds:['image','video']}}
const expiration=Date.now()+900000,bindings=new Map([['a1','u_1'],['a2','u_1'],['b1','u_2']].map(([id,subject])=>[id,{...site,subject,sessionRef:'fixture-'+id,generation:id,expiresAt:expiration,scopes:['profile'],groupId:7,allowedGroupIds:[7]}]))
const adapter={
 async resolveSession(req){const m=/(?:^|;\s*)studio-fixture=(a1|a2|b1)(?:;|$)/.exec(req.headers.cookie||'');return m?{state:'authenticated',binding:bindings.get(m[1])}:{state:'signed-out'}},
 async isSessionCurrent(b){return [...bindings.values()].some(x=>x.sessionRef===b.sessionRef&&x.subject===b.subject)},
 async authorizeProjects(b){return {binding:b,read:true,write:true}},
 async authorizeMediaLab(b){return {binding:b,bindingRef:'synthetic-lab-'+b.subject,synthetic:true,groupIds:[7],mediaKinds:['image','video']}}
}
let projectRoutes,labRoutes
const mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml','.txt':'text/plain','.woff2':'font/woff2'}
const server=http.createServer(async(req,res)=>{
 try{
  if(req.url==='/studio/api/projects'||req.url.startsWith('/studio/api/projects/'))return await projectRoutes(req,res)
  if(req.url.startsWith('/studio/api/media-lab/'))return await labRoutes(req,res)
  if(req.method!=='GET'){res.writeHead(405);res.end();return}
  if(req.url.startsWith('/studio/api/')){res.writeHead(501,{'Content-Type':'application/json'});res.end('{"version":1,"state":"unavailable"}');return}
  const file=path.resolve(root,'.'+(req.url==='/'?'/index.html':new URL(req.url,'http://127.0.0.1').pathname));if(!file.startsWith(root+path.sep))throw Error()
  const raw=await fsp.readFile(file);res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream'});res.end(raw)
 }catch{if(!res.headersSent)res.writeHead(404);res.end()}
})
server.listen(0,'127.0.0.1',()=>{const origin='http://127.0.0.1:'+server.address().port;projectRoutes=createWebProjectRoutes({origin,sites:[site],adapter,store:projects});labRoutes=createMediaLabRoutes({origin,sites:[site],adapter,store:lab});console.log(origin)})
let closing=false;function finish(){if(closing)return;closing=true;server.closeAllConnections();server.close(()=>{projects.close();lab.close();fs.rmSync(dir,{recursive:true,force:true});process.exit(0)})}
process.on('SIGTERM',finish);process.on('SIGINT',finish)

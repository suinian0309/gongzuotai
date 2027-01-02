'use strict'
// Browser QA only: loopback, synthetic cookie identities, one temporary SQLite vault.
const fs=require('node:fs'),fsp=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),http=require('node:http'),{createRequire}=require('node:module')
const {createProjectStore}=require('../web-project-store.cjs'),{createWebProjectRoutes}=require('../web-project-routes.cjs')
const esbuild=createRequire(require.resolve('vite'))('esbuild'),root=path.resolve(__dirname,'../../.artifacts/web')
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'studio-account-canvas-'))
const validator=path.join(dir,'validator.cjs')
esbuild.buildSync({entryPoints:[path.resolve(__dirname,'../../src/studio/ProjectTransfer.ts')],bundle:true,platform:'node',target:'node22',format:'cjs',outfile:validator,logLevel:'silent'})
const store=createProjectStore({filename:path.join(dir,'fixture.sqlite'),validateArchive:require(validator).readProjectArchive})
const site={environment:'b-test',tenantId:'canvas-fixture',region:'fixture',issuer:'https://fixture.invalid',clientId:'fixture-web',webProjects:{registered:true}}
const expiration=Date.now()+900000
const bindings=new Map([['a1','u_1'],['a2','u_1'],['b1','u_2']].map(([session,subject])=>[session,{...site,subject,sessionRef:'fixture-'+session,generation:session,expiresAt:expiration,scopes:['profile']}]))
const adapter={
 async resolveSession(req){const match=/(?:^|;\s*)studio-fixture=(a1|a2|b1)(?:;|$)/.exec(req.headers.cookie||'');return match?{state:'authenticated',binding:bindings.get(match[1])}:{state:'signed-out'}},
 async isSessionCurrent(b){return [...bindings.values()].some(v=>v.sessionRef===b.sessionRef&&v.subject===b.subject)},
 async authorizeProjects(b){return {binding:b,read:true,write:true}}
}
let routes
const mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml','.txt':'text/plain','.woff2':'font/woff2'}
const server=http.createServer(async(req,res)=>{
 try{
  if(req.url==='/studio/api/projects'||req.url.startsWith('/studio/api/projects/'))return await routes(req,res)
  if(req.method!=='GET'){res.writeHead(405);res.end();return}
  if(req.url.startsWith('/studio/api/')){res.writeHead(501,{'Content-Type':'application/json'});res.end('{"version":1,"state":"unavailable"}');return}
  const file=path.resolve(root,'.'+(req.url==='/'?'/index.html':new URL(req.url,'http://127.0.0.1').pathname))
  if(!file.startsWith(root+path.sep))throw Error()
  const raw=await fsp.readFile(file);res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream'});res.end(raw)
 }catch{if(!res.headersSent)res.writeHead(404);res.end()}
})
server.listen(0,'127.0.0.1',()=>{
 const origin='http://127.0.0.1:'+server.address().port
 routes=createWebProjectRoutes({origin,sites:[site],adapter,store});console.log(origin)
})
let closing=false
function finish(){if(closing)return;closing=true;server.closeAllConnections();server.close(()=>{store.close();fs.rmSync(dir,{recursive:true,force:true});process.exit(0)})}
process.on('SIGTERM',finish);process.on('SIGINT',finish)

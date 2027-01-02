'use strict'
// Real independent SQLite stores and same-origin routes; stdin controls only synthetic lifecycle changes.
const fs=require('node:fs'),fsp=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),http=require('node:http'),z=require('node:zlib'),readline=require('node:readline')
const {createRequire}=require('node:module'),esbuild=createRequire(require.resolve('vite'))('esbuild')
const {createAssetStore}=require('../web-asset-store.cjs'),{createWebAssetRoutes}=require('../web-asset-routes.cjs')
const {createProjectStore}=require('../web-project-store.cjs'),{createWebProjectRoutes}=require('../web-project-routes.cjs')
const root=path.resolve(__dirname,'../../.artifacts/web'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'studio-canvas-private-'))
const entry=path.join(dir,'validator.cjs')
esbuild.buildSync({entryPoints:[path.resolve(__dirname,'../../src/studio/ProjectTransfer.ts')],bundle:true,platform:'node',target:'node22',format:'cjs',outfile:entry,logLevel:'silent'})
const assets=createAssetStore({filename:path.join(dir,'synthetic-assets.sqlite')}),projects=createProjectStore({filename:path.join(dir,'synthetic-projects.sqlite'),validateArchive:require(entry).readProjectArchive})
const site={environment:'b-test',region:'fixture',tenantId:'studio-fixture',issuer:'https://fixture.invalid',clientId:'fixture-web',webAssets:{registered:true},webProjects:{registered:true}}
const expiresAt=Date.now()+900000,bindings=new Map([['a1','u_1'],['a2','u_1'],['b1','u_2']].map(([id,subject])=>[id,{...site,subject,sessionRef:'fixture-'+id,generation:id,expiresAt,scopes:['profile']}]))
const A='11111111-2222-4333-8444-555555555555',B='aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',T='12345678-1234-4234-9234-123456789abc'
function pixel(red,green,blue){
 const chunk=(t,data)=>{const tag=Buffer.from(t),len=Buffer.alloc(4),sum=Buffer.alloc(4);len.writeUInt32BE(data.length);let crc=-1;for(const b of Buffer.concat([tag,data])){crc^=b;for(let k=0;k<8;k++)crc=crc>>>1^(crc&1?0xedb88320:0)}sum.writeUInt32BE((crc^-1)>>>0);return Buffer.concat([len,tag,data,sum])}
 const h=Buffer.alloc(13);h.writeUInt32BE(1,0);h.writeUInt32BE(1,4);h[8]=8;h[9]=6
 return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',h),chunk('IDAT',z.deflateSync(Buffer.from([0,red,green,blue,255]))),chunk('IEND',Buffer.alloc(0))])
}
assets.save(bindings.get('a1'),A,'A-原创私有蓝像素.png','image/png',pixel(30,90,230))
assets.save(bindings.get('a1'),T,'A-普通文本.txt','text/plain',Buffer.from('自己的测试文字'))
assets.save(bindings.get('b1'),B,'B-原创私有绿像素.png','image/png',pixel(80,210,40))
let bAllowed=true
const adapter={
 async resolveSession(req){const m=/(?:^|;\s*)studio-fixture=(a1|a2|b1)(?:;|$)/.exec(req.headers.cookie||'');return m?{state:'authenticated',binding:bindings.get(m[1])}:{state:'signed-out'}},
 async isSessionCurrent(b){return [...bindings.values()].some(v=>v.sessionRef===b.sessionRef&&v.subject===b.subject)},
 async authorizeAssets(b){return {binding:b,read:b.subject!=='u_2'||bAllowed,write:false}},
 async authorizeProjects(b){return {binding:b,read:true,write:true}}
}
let assetRoutes,projectRoutes
const mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2'}
const server=http.createServer(async(req,res)=>{
 try{
  if(req.url==='/studio/api/assets'||req.url.startsWith('/studio/api/assets/'))return await assetRoutes(req,res)
  if(req.url==='/studio/api/projects'||req.url.startsWith('/studio/api/projects/'))return await projectRoutes(req,res)
  if(req.method!=='GET'){res.writeHead(405);res.end();return}
  if(req.url.startsWith('/studio/api/')){res.writeHead(501,{'Content-Type':'application/json'});res.end('{"version":1,"state":"unavailable"}');return}
  const file=path.resolve(root,'.'+(req.url==='/'?'/index.html':new URL(req.url,'http://127.0.0.1').pathname));if(!file.startsWith(root+path.sep))throw Error()
  res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream'});res.end(await fsp.readFile(file))
 }catch{if(!res.headersSent)res.writeHead(404);res.end()}
})
server.listen(0,'127.0.0.1',()=>{const origin='http://127.0.0.1:'+server.address().port;assetRoutes=createWebAssetRoutes({origin,sites:[site],adapter,store:assets});projectRoutes=createWebProjectRoutes({origin,sites:[site],adapter,store:projects});console.log(origin)})
const commands=readline.createInterface({input:process.stdin})
commands.on('line',line=>{
 try{
  if(line==='delete-a')assets.remove(bindings.get('a1'),A)
  else if(line==='revoke-b')bAllowed=false
  else if(line==='grant-b')bAllowed=true
  else if(line==='check-v2'){
   const invalid={format:'kejicode.studio.project',version:1,project:{id:'v2-rejected',type:'canvas',title:'测试',createdAt:1,updatedAt:1,stages:[],document:{kind:'canvas',schema:2,graph:{format:'kejicode.canvas',version:1,title:'测试',nodes:[{id:'n1',kind:'image',assetId:B,title:'不能保存',text:'',position:{x:0,y:0},width:240,height:160}],edges:[],viewport:{x:0,y:0,zoom:1}}}},works:[],excludedJobs:0}
   let r;try{projects.save(bindings.get('a1'),'v2-rejected',0,JSON.stringify(invalid),'canvas')}catch(e){r=e.status}
   if(r!==422||projects.list(bindings.get('a1'),'canvas').length||projects.list(bindings.get('b1'),'canvas').length)throw Error('unsafe v2 or unexpected project data')
  }else throw Error('unknown fixture command')
  console.log('OK '+line)
 }catch(e){console.log('FAIL '+String(e))}
})
let closing=false
function finish(){if(closing)return;closing=true;commands.close();server.closeAllConnections();server.close(()=>{assets.close();projects.close();fs.rmSync(dir,{recursive:true,force:true});process.exit(0)})}
process.on('SIGTERM',finish);process.on('SIGINT',finish)

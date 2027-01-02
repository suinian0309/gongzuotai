// Local Studio preview. Reuse the desktop relay with a build-time fixed gateway.
const http=require('node:http')
const {createWebAccountRoutes}=require('./web-account-routes.cjs')
const {createWebProjectRoutes}=require('./web-project-routes.cjs')
const identityRoutes=require('./web-identity-routes.cjs').createWebIdentityRoutes() // no Web registration on local preview
const catalogIdentityRoutes=require('./web-catalog-identity.cjs').disabledCatalogIdentityRoutes() // no independent catalog registration
const {createWebDialogueRoutes,DIALOGUE_PATH}=require('./web-dialogue-routes.cjs')
const {createMediaLabRoutes,MEDIA_LAB_PATH}=require('./web-media-lab-routes.cjs')
const {join}=require('node:path')
const fs=require('node:fs/promises')
const root=join(__dirname,'../.artifacts/web')
const req=require('node:module').createRequire(require.resolve('vite'))
const out=join(__dirname,'../.artifacts/local-relay.cjs')
req('esbuild').buildSync({entryPoints:[join(__dirname,'../src/studio/gateway.ts')],bundle:true,platform:'node',format:'cjs',outfile:out})
const {relay}=require(out)
const endpoint=require('./endpoint.json')
const port=Number(process.env.STUDIO_PORT||18762)
const host='127.0.0.1:'+port
const accountRoutes=createWebAccountRoutes({origin:'http://'+host})
const assetRoutes=require('./web-asset-routes.cjs').createWebAssetRoutes({origin:'http://'+host})
const mediaLabRoutes=createMediaLabRoutes({origin:'http://'+host}) // no test registration, store or mock result on ordinary preview.
const dialogueRoutes=createWebDialogueRoutes({origin:'http://'+host}) // default unregistered; no local model/provider impersonation.
const projectRoutes=createWebProjectRoutes({origin:'http://'+host}) // unregistered preview stays closed; no local user impersonation.
const mime={txt:'text/plain; charset=utf-8',js:'text/javascript',css:'text/css',png:'image/png',html:'text/html',woff2:'font/woff2',svg:'image/svg+xml'}
http.createServer(async(r,res)=>{
 res.setHeader('Cache-Control','no-store')
 res.setHeader('X-Content-Type-Options','nosniff')
 res.setHeader('X-Frame-Options','DENY')
 const fail=code=>{res.writeHead(code);res.end()}
 if(r.headers.host!==host)return fail(403)
 try{
   if(await identityRoutes(r,res)||await catalogIdentityRoutes(r,res))return
   if(typeof r.url==='string'&&(r.url==='/studio/api/assets'||r.url.startsWith('/studio/api/assets/')))return await assetRoutes(r,res)
   if(typeof r.url==='string'&&r.url.startsWith(MEDIA_LAB_PATH+'/'))return await mediaLabRoutes(r,res)
   if(typeof r.url==='string'&&r.url.startsWith(DIALOGUE_PATH+'/'))return await dialogueRoutes(r,res)
   if(typeof r.url==='string'&&(r.url==='/studio/api/projects'||r.url.startsWith('/studio/api/projects/')))return await projectRoutes(r,res)
   if(typeof r.url==='string'&&r.url.startsWith('/studio/api/session/'))return await accountRoutes(r,res)
   if(r.method==='POST'&&r.url==='/studio/send'){
     if(r.headers.origin!=='http://'+host||r.headers['content-type']!=='application/json')return fail(403)
     let length=0;const chunks=[]
     for await(const chunk of r){length+=chunk.length;if(length>13*1024*1024)return fail(413);chunks.push(chunk)}
     const result=await relay(endpoint,JSON.parse(Buffer.concat(chunks).toString('utf8')))
     res.setHeader('Content-Type','application/json');res.end(JSON.stringify(result));return
   }
   if(r.method!=='GET')return fail(405)
   const downloads=new Map([['/download/windows','Kejicode-Studio-win-x64.zip'],['/download/android','Kejicode-Studio-debug.apk'],['/download/dsh','studio-package.tgz']])
   const name=downloads.get(r.url)
   if(name){
     const file=join(root,'..',name)
     const stat=await fs.stat(file)
     res.setHeader('Content-Type','application/octet-stream')
     res.setHeader('Content-Disposition','attachment; filename="'+name+'"')
     res.setHeader('Content-Length',stat.size)
     require('node:fs').createReadStream(file).on('error',()=>res.destroy()).pipe(res)
     return
   }
   const path=r.url==='/'?'/index.html':r.url
   if(path!=='/index.html'&&!/^\/licenses\/[a-zA-Z0-9_.-]{1,72}\.txt$/.test(path)&&!/^\/assets\/[A-Za-z0-9_.-]+\.(js|css|png|svg|woff2)$/.test(path))return fail(404)
   const data=await fs.readFile(join(root,path))
   res.setHeader('Content-Type',mime[path.split('.').pop()]);res.end(data)
 }catch(e){
   const code=Number(/HTTP (\d{3})/.exec(e.message)?.[1]||502)
   fail(code)
 }
}).listen(port,'127.0.0.1',()=>console.log('Kejicode Studio http://'+host))

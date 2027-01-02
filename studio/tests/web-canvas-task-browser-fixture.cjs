'use strict'
// Isolated fixture: reuse the authenticated read-only catalog/receipt route with synthetic binding.
const fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http')
const {create}=require('./web-catalog-journey.cjs'),root=path.resolve(__dirname,'../../.artifacts/web')
const mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2','.txt':'text/plain'}
let fixture
const server=http.createServer(async(req,res)=>{
 try{
  if(req.method!=='GET'){res.writeHead(405);res.end();return}
  if(req.url.startsWith('/studio/api/session/catalog/')||req.url.startsWith('/studio/api/session/tasks/receipt'))return await fixture.routes(req,res)
  if(req.url.startsWith('/studio/api/')){res.writeHead(501,{'Content-Type':'application/json'});res.end('{"version":1,"state":"unavailable"}');return}
  const file=path.resolve(root,'.'+(req.url==='/'?'/index.html':new URL(req.url,'http://127.0.0.1').pathname))
  if(!file.startsWith(root+path.sep))throw Error()
  const raw=await fs.readFile(file);res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream'});res.end(raw)
 }catch{if(!res.headersSent)res.writeHead(404);res.end()}
})
server.listen(0,'127.0.0.1',()=>{const origin='http://127.0.0.1:'+server.address().port;fixture=create(origin);console.log(origin)})
process.on('SIGTERM',()=>{server.closeAllConnections();server.close(()=>process.exit(0))})

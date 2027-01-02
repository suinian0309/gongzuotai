'use strict'
// Standalone loopback-only offline Web preview pack. This file has no provider or
// production startup path. It is also copied byte-for-byte to launch.cjs.
const fs=require('node:fs'),fsp=require('node:fs/promises'),path=require('node:path'),http=require('node:http')
const {createHash}=require('node:crypto'),{spawnSync}=require('node:child_process')
const FORMAT='kejicode.studio.web-offline-preview',FIXTURE='https://fixture.invalid/v1'
const CONTRACTS=['web-account-routes.cjs','web-catalog-contract.cjs','web-identity-routes.cjs','web-asset-routes.cjs','web-asset-store.cjs','web-project-routes.cjs','web-project-store.cjs','web-vault-access.cjs','web-dialogue-routes.cjs','web-media-lab-routes.cjs','web-media-lab-store.cjs']
const LICENSES=['index.txt','gongzuotai-MIT.txt','videofly-MIT.txt','beatdesign-Apache-2.0.txt','infinite-canvas-MIT.txt','infinite-canvas-adaptations.txt','web-sources.txt','aid-studio-MIT.txt','react-flow-and-dependencies.txt']
const ROOT_FILES=['launch.cjs','start-preview.ps1','start-preview.sh','README.txt']
const MAX_FILE=32*1024*1024,MAX_TOTAL=128*1024*1024,MAX_COUNT=800
const safeName=s=>typeof s==='string'&&/^[A-Za-z0-9_.\/-]+$/.test(s)&&s.split('/').every(p=>p&&p!=='.'&&p!=='..')
function requireNode(){if(Number(process.versions.node.split('.')[0])<24)throw Error('Node 24+ is required. Install it yourself before retrying; this tool does not download dependencies.')}
function absolute(p){if(typeof p!=='string'||!path.isAbsolute(p))throw Error('An explicit absolute directory path is required.');return path.normalize(p)}
const digest=b=>createHash('sha256').update(b).digest('hex')
const permitted=s=>ROOT_FILES.includes(s)||CONTRACTS.some(n=>s==='contracts/'+n)||s==='public/index.html'||/^public\/assets\/[A-Za-z0-9_.-]+\.(js|css|svg|png|woff2)$/.test(s)||LICENSES.some(n=>s==='public/licenses/'+n)
async function bytes(p){const s=await fsp.lstat(p);if(!s.isFile()||s.size>MAX_FILE||s.size<1)throw Error('Unexpected package file');const b=await fsp.readFile(p);if(b.length!==s.size)throw Error('Package file changed');return b}
async function tree(dir){
 if(!(await fsp.lstat(dir)).isDirectory())throw Error('Package root must be a directory, not a symlink')
 const rows=[];let total=0
 async function walk(at,rel){for(const entry of (await fsp.readdir(at,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name,'en'))){
  const name=rel?rel+'/'+entry.name:entry.name,p=path.join(at,entry.name)
  if(!safeName(name)||entry.isSymbolicLink())throw Error('Unexpected path/link in preview package')
  if(entry.isDirectory()){if(!['public','public/assets','public/licenses','contracts'].includes(name))throw Error('Unexpected directory');await walk(p,name);continue}
  if(name==='manifest.json'){if(!entry.isFile())throw Error('Invalid manifest');continue}
  if(!entry.isFile()||!permitted(name)||rows.length>=MAX_COUNT)throw Error('Unexpected file in offline package')
  const b=await bytes(p);total+=b.length;if(total>MAX_TOTAL)throw Error('Preview package exceeds total size limit')
  rows.push({path:name,bytes:b.length,sha256:digest(b)})
 }}
 await walk(dir,'')
 for(const p of [...ROOT_FILES,...CONTRACTS.map(n=>'contracts/'+n),'public/index.html',...LICENSES.map(n=>'public/licenses/'+n)])if(!rows.some(r=>r.path===p))throw Error('Required offline file missing')
 if(!rows.some(x=>x.path.startsWith('public/assets/')&&x.path.endsWith('.js')))throw Error('Missing Web JavaScript')
 return rows.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0)
}
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k))
const metaValid=m=>exact(m,['revision','tree'])&&/^[a-f0-9]{40}$/.test(m.revision)&&/^[a-f0-9]{40}$/.test(m.tree)
async function verify(dir){
 requireNode();dir=absolute(dir)
 const f=path.join(dir,'manifest.json'),s=await fsp.lstat(f);if(!s.isFile()||s.size>256*1024)throw Error('Incomplete or invalid offline manifest')
 const v=JSON.parse(await fsp.readFile(f,'utf8'))
 if(!exact(v,['format','version','mode','provider','productionReady','source','files'])||v.format!==FORMAT||v.version!==1||v.mode!=='offline-preview'||v.provider!==false||v.productionReady!==false||!metaValid(v.source)||!Array.isArray(v.files)||v.files.length>MAX_COUNT)throw Error('Offline manifest is invalid')
 const actual=await tree(dir);if(JSON.stringify(actual)!==JSON.stringify(v.files))throw Error('Package contents no longer match manifest')
 return v
}
function git(root,...args){const r=spawnSync('git',args,{cwd:root,encoding:'utf8',windowsHide:true});if(r.status!==0)throw Error('A Git checkout is required for a reproducible preview package.');return r.stdout.trim()}
function sourceMeta(root){if(git(root,'status','--porcelain','--untracked-files=normal'))throw Error('Commit or move untracked/changed source files before packaging a named candidate.');const v={revision:git(root,'rev-parse','HEAD'),tree:git(root,'rev-parse','HEAD^{tree}')};if(!metaValid(v))throw Error('Unknown source revision');return v}
async function pack(out,root=path.resolve(__dirname,'..')){
 requireNode();out=absolute(out);const source=sourceMeta(root)
 // Native Vite is intentionally invoked only from the already-installed lockfile
 // dependencies. The reserved endpoint is not a real gateway; no existing
 // studio/endpoint.json is changed by this special build mode.
 const vite=path.join(path.dirname(require.resolve('vite/package.json',{paths:[root]})),'bin','vite.js')
 await fsp.mkdir(out,{recursive:false,mode:0o700})
 const pub=path.join(out,'public')
 const env={...process.env,STUDIO_URL:FIXTURE,STUDIO_OFFLINE_RELEASE:'1'}
 delete env.NODE_OPTIONS
 const build=spawnSync(process.execPath,[vite,'build','--config','studio/vite.config.ts','--outDir',pub],{cwd:root,env,stdio:'inherit',windowsHide:true})
 if(build.status!==0)throw Error('Offline build failed; no manifest was issued.')
 const index=path.join(pub,'index.html'),html=await fsp.readFile(index,'utf8'),anchor='<div id="root"></div>'
 if(html.split(anchor).length!==2)throw Error('Preview disclosure could not be inserted')
 await fsp.writeFile(index,html.replace(anchor,'<aside role="status" style="padding:8px 16px;background:#f0f1f2;color:#333;text-align:center;font:13px/1.5 system-ui;">离线预览包 · 未连接登录、真实模型、账户存储或支付。 本机软件功能免费；可选在线模型服务以本站实际授权和计价为准。</aside>'+anchor),'utf8')
 await fsp.mkdir(path.join(out,'contracts'))
 for(const n of CONTRACTS)await fsp.copyFile(path.join(root,'studio',n),path.join(out,'contracts',n),fs.constants.COPYFILE_EXCL)
 await fsp.copyFile(path.join(root,'studio','web-offline-release.cjs'),path.join(out,'launch.cjs'),fs.constants.COPYFILE_EXCL)
 await fsp.writeFile(path.join(out,'start-preview.ps1'),'param([ValidateRange(0,65535)][int]$Port=0)\n$ErrorActionPreference="Stop"\nnode (Join-Path $PSScriptRoot "launch.cjs") serve $Port\nexit $LASTEXITCODE\n',{flag:'wx'})
 await fsp.writeFile(path.join(out,'start-preview.sh'),'#!/usr/bin/env sh\nset -eu\nDIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"\nexec node "$DIR/launch.cjs" serve "${1:-0}"\n',{flag:'wx',mode:0o755})
 await fsp.writeFile(path.join(out,'README.txt'),'KejiCode Studio Web offline preview / 离线预览包\n本机软件功能免费；在线模型服务为可选项，须另外获得真实站授权，费用以实际站点计价为准。本包未连接这些服务。\nNode 24+，不需 npm install。不包含登录/真实生成/结算、桌面安装包或用户数据库。离线只绑定 127.0.0.1。\n先运行 node launch.cjs verify，再运行 node launch.cjs serve，浏览 stdout 的本机 URL；Ctrl+C 停止。0 = 自动选择本机空闲端口，也可指定 1–65535；日常本机创作建议固定空闲端口（如 18762），浏览器工作区按同源地址+端口隔离，改变端口/浏览器资料不会自动同步。端口占用请另选，不关闭已有服务。\nWindows: start-preview.ps1；Linux: sh start-preview.sh。日志不要写入包目录。\n不要把本包暴露到互联网，不要改装成生产服务。manifest 仅完整性核验，不是数字签名。保留旧包，以新目录并行校验后手工切换；不要覆盖用户工作区/数据库。\n',{flag:'wx'})
 // Revision is rechecked after the build. No live or incomplete output has a valid manifest.
 const after={revision:git(root,'rev-parse','HEAD'),tree:git(root,'rev-parse','HEAD^{tree}')}
 if(JSON.stringify(source)!==JSON.stringify(after)||git(root,'diff','--name-only','HEAD','--'))throw Error('Source changed during packaging')
 const files=await tree(out),manifest={format:FORMAT,version:1,mode:'offline-preview',provider:false,productionReady:false,source,files}
 await fsp.writeFile(path.join(out,'manifest.json'),JSON.stringify(manifest,null,2)+'\n',{flag:'wx',mode:0o600})
 return verify(out)
}
function loadRoutes(dir,origin){
 const use=n=>require(path.join(dir,'contracts',n))
 const account=use('web-account-routes.cjs').createWebAccountRoutes({origin})
 const projects=use('web-project-routes.cjs').createWebProjectRoutes({origin})
 const assets=use('web-asset-routes.cjs').createWebAssetRoutes({origin})
 const identity=use('web-identity-routes.cjs').createWebIdentityRoutes()
 const dialogue=use('web-dialogue-routes.cjs'),media=use('web-media-lab-routes.cjs')
 const dialog=dialogue.createWebDialogueRoutes({origin}),lab=media.createMediaLabRoutes({origin})
 return async(req,res)=>{
  if(await identity(req,res))return true
  const u=req.url
  // Catalog status/identity are always unavailable in the offline package.
  // Do not import the credential-bearing provider or catalog authority at all.
  if(u==='/studio/api/session/catalog/status'||u==='/studio/identity/catalog'||u.startsWith('/studio/identity/catalog/')){res.writeHead(501,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify({version:1,state:'unavailable'}));return true}
  if(u==='/studio/api/projects'||u.startsWith('/studio/api/projects/')){await projects(req,res);return true}
  if(u==='/studio/api/assets'||u.startsWith('/studio/api/assets/')){await assets(req,res);return true}
  if(u.startsWith('/studio/api/session/')){await account(req,res);return true}
  if(u.startsWith(dialogue.DIALOGUE_PATH+'/')){await dialog(req,res);return true}
  if(u.startsWith(media.MEDIA_LAB_PATH+'/')){await lab(req,res);return true}
  return false
 }
}
const MIME={html:'text/html; charset=utf-8',txt:'text/plain; charset=utf-8',js:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',png:'image/png',svg:'image/svg+xml',woff2:'font/woff2'}
const CSP="default-src 'none'; connect-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob: data:; font-src 'self' data:; worker-src 'self' blob:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'"
async function serve(dir,port=0){
 const manifest=await verify(dir);if(!Number.isSafeInteger(port)||port<0||port>65535)throw Error('Port must be 0–65535')
 dir=absolute(dir);const files=new Map(manifest.files.filter(r=>r.path.startsWith('public/')).map(r=>['/'+r.path.slice(7),r]))
 let origin,routes
 const server=http.createServer(async(req,res)=>{
  const json=(code,data)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data))}
  res.setHeader('Cache-Control','no-store');res.setHeader('Content-Security-Policy',CSP);res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Frame-Options','DENY')
  if(!origin||req.headers.host!==new URL(origin).host)return json(403,{version:1,state:'forbidden'})
  try{
   if(req.method==='GET'&&req.url==='/studio/health')return json(200,{version:1,mode:'offline-preview',state:'local-ready',artifactVerifiedAtStart:true,productionReady:false,identity:false,provider:false,projects:false,assets:false,media:false,payment:false})
   if(await routes(req,res))return
   // No legacy relay, dynamic provider, synthetic authority or forward proxy exists.
   // Never read or pass a submitted request body into an external client.
   if(req.url==='/studio/send'||req.url.startsWith('/studio/api/'))return json(501,{version:1,state:'unavailable',mode:'offline-preview'})
   if(req.method!=='GET')return json(405,{version:1,state:'method-not-allowed'})
   const row=files.get(req.url==='/'?'/index.html':req.url)
   if(!row)return json(404,{version:1,state:'not-found'})
   const data=await bytes(path.join(dir,row.path));if(data.length!==row.bytes||digest(data)!==row.sha256)return json(503,{version:1,state:'package-changed'})
   res.writeHead(200,{'Content-Type':MIME[row.path.split('.').pop()]||'application/octet-stream'});res.end(data)
  }catch{if(!res.headersSent)json(503,{version:1,state:'unavailable'});else res.destroy()}
 })
 await new Promise((ok,no)=>server.once('error',no).listen(port,'127.0.0.1',ok))
 try{origin='http://127.0.0.1:'+server.address().port;routes=loadRoutes(dir,origin)}catch(e){server.close();throw e}
 return {origin,close:()=>new Promise((ok,no)=>{server.close(e=>e?no(e):ok());server.closeAllConnections()})}
}
if(require.main===module)(async()=>{
 const [op,arg,...rest]=process.argv.slice(2);if(rest.length)throw Error('Unexpected argument')
 const packaged=path.basename(__filename)==='launch.cjs'
 if(op==='pack'&&!packaged&&arg){const v=await pack(arg);console.log(JSON.stringify({status:'offline-preview-package-verified',productionReady:false,files:v.files.length,source:v.source}));return}
 if(op==='verify'&&(packaged?!arg:!!arg)){const v=await verify(packaged?__dirname:arg);console.log(JSON.stringify({status:'integrity-verified',mode:v.mode,productionReady:false,files:v.files.length,source:v.source}));return}
 if(op==='serve'&&packaged&&(!arg||/^\d{1,5}$/.test(arg))){const s=await serve(__dirname,arg===undefined?0:Number(arg));console.log(JSON.stringify({mode:'offline-preview',productionReady:false,url:s.origin}));for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{void s.close()});return}
 throw Error('Usage: source: pack ABS_NEW_DIR | verify ABS_DIR; bundle: verify | serve [PORT]')
})().catch(e=>{console.error(e.message);process.exitCode=1})
module.exports={pack,verify,serve}

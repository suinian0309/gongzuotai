import {lazy,Suspense,useCallback,useEffect,useRef,useState,type ReactNode} from 'react'
import {List,X,ArrowRight,Sun,Moon,ArrowLeft} from '@phosphor-icons/react'
import type {Workspace} from '../workspace'
import type {StudioProject} from '../workflows'
import useMediaQuery from './vendor/videofly/use-media-query'
import {WebDiscover} from './WebDiscover'
import {WebDemoDesk} from './WebDemoDesk'
import {ErrorBoundary} from '../../client/app/ErrorBoundary'
import {WebReviewDialog} from './WebReviewDialog'
import {WebHelp} from './WebHelp'
import type {CanvasTaskHandoff} from './webCanvasTaskHandoff'
import {readWebRoute,webLabels,legacyDestination,type WebRoute} from './webRoutes'
import {makeReview,acceptReview,type DemoDraft,type RehearsalReview} from './webRehearsal'
import {CutTimelineWeb} from '../editors/CutTimelineContext'
import './webStudio.css'
const WebReference=lazy(()=>import('./WebReferenceDesk').then(x=>({default:x.WebReferenceDesk})))
const WebSkills=lazy(()=>import('./WebSkillLibrary').then(x=>({default:x.WebSkillLibrary})))
const WebDialogue=lazy(()=>import('./WebCreativeDialogue').then(x=>({default:x.WebCreativeDialogue})))
const WebCreator=lazy(()=>import('./WebCreatorDesk'))
const WebCanvas=lazy(()=>import('./WebCanvasDesk').then(x=>({default:x.WebCanvasDesk})))
const WebDirector=lazy(()=>import('./WebDirectorDesk').then(x=>({default:x.WebDirectorDesk})))
const WebShotDraft=lazy(()=>import('./WebShotDraftHandoff').then(x=>({default:x.WebShotDraftHandoff})))
const WebTaskReceipts=lazy(()=>import('./WebTaskReceipts').then(x=>({default:x.WebTaskReceipts})))
const WebMediaLab=lazy(()=>import('./WebMediaLab').then(x=>({default:x.WebMediaLab})))
const WebAssetVault=lazy(()=>import('./WebAssetVault').then(x=>({default:x.WebAssetVault})))
const WebProjectVault=lazy(()=>import('./WebProjectVault').then(x=>({default:x.WebProjectVault})))
const WebAccount=lazy(()=>import('./WebAccountSurface').then(x=>({default:x.WebAccountSurface})))
type Props={onCopyAsset:(w:import('../workspace').Work,target?:import('./webWorkAssets').WorkTarget)=>Promise<void>;workspace:Workspace;onRestore:(a:import('../ProjectTransfer').ProjectArchive)=>Promise<void>;onTool:(route:WebRoute)=>void;onProject:(p:StudioProject)=>boolean;onOpenProject:(id:string)=>boolean;existing:ReactNode}
const navbar:WebRoute[]=['home','create','dialogue','drama','canvas','models','projects','assets','tasks']
function sessionDemo(){try{return sessionStorage.getItem('kc.web.preview.mode.v1')==='on'}catch{return false}}
function themeOf(){try{return localStorage.getItem('kc.web.appearance.v1')==='dark'?'dark':'light'}catch{return 'light'}}
export function WebStudioSurface({workspace,onCopyAsset,onRestore,onTool,onProject,onOpenProject,existing}:Props){
 const [route,change]=useState<WebRoute>(()=>readWebRoute(location.hash)),[mobile,menu]=useState(false),[theme,themes]=useState(themeOf),[ann,announcements]=useState(false)
 const [demo,toggle]=useState(sessionDemo),[review,setReview]=useState<RehearsalReview>(),[error,message]=useState(''),[revision,rev]=useState(0)
 const [models,setCatalog]=useState<import('./WebCreatorDesk').WebModel[]>([]),[prefill,refill]=useState<{id:string;text:string}>()
 const [canvasDraft,setCanvasDraft]=useState<string>()
 const [taskHandoff,setTaskHandoff]=useState<CanvasTaskHandoff>()
 const [directorDraft,setDirectorDraft]=useState<{id:string;text:string}>()
 const callback=useRef(onTool);callback.current=onTool
 const opts=useMediaQuery()
 const navRef=useRef<HTMLElement>(null),navButton=useRef<HTMLButtonElement>(null),mainRef=useRef<HTMLDivElement>(null)
 useEffect(()=>{if(!mobile)return;const frame=requestAnimationFrame(()=>navRef.current?.querySelector<HTMLAnchorElement>('a')?.focus());return()=>cancelAnimationFrame(frame)},[mobile])
 function followMenu(){if(mobile){menu(false);requestAnimationFrame(()=>mainRef.current?.focus({preventScroll:true}))}}
 useEffect(()=>{const listen=()=>{const r=readWebRoute(location.hash);change(r);menu(false);announcements(false);setReview(undefined);message('');if(legacyDestination[r]!==undefined)callback.current(r);window.scrollTo(0,0)};listen();window.addEventListener('hashchange',listen);return()=>window.removeEventListener('hashchange',listen)},[])
 useEffect(()=>{let alive=true;if(demo)import('./WebCreatorDesk').then(m=>{if(alive)setCatalog(m.createDemoWebCatalog().map(r=>r.invokable?{...r,billing:{basis:r.kind==='video'?'second' as const:'item' as const,amount:1,unit:'演示单位（无现金价值）'}}:r))}).catch(()=>{if(alive)message('演示目录加载失败；没有发送模型请求')});else setCatalog([]);return()=>{alive=false}},[demo])
 useEffect(()=>{
  const clear=()=>setTaskHandoff(undefined),hidden=()=>{if(document.visibilityState==='hidden')clear()}
  window.addEventListener('pagehide',clear);window.addEventListener('offline',clear);document.addEventListener('visibilitychange',hidden)
  return()=>{window.removeEventListener('pagehide',clear);window.removeEventListener('offline',clear);document.removeEventListener('visibilitychange',hidden)}
 },[])
 useEffect(()=>{if(route!=='canvas')setTaskHandoff(undefined)},[route])
 useEffect(()=>{if(!taskHandoff)return;const t=setTimeout(()=>setTaskHandoff(undefined),Math.max(0,taskHandoff.expiresAt-Date.now()));return()=>clearTimeout(t)},[taskHandoff])
 const go=useCallback((r:WebRoute)=>{menu(false);announcements(false);if(readWebRoute(location.hash)===r){if(legacyDestination[r]!==undefined)callback.current(r);window.scrollTo(0,0)}else location.hash='/'+r},[])
 function handoffTask(h:CanvasTaskHandoff){setCanvasDraft(undefined);setTaskHandoff(h);go('canvas')}
 function setDemo(on:boolean){try{if(on)sessionStorage.setItem('kc.web.preview.mode.v1','on');else sessionStorage.removeItem('kc.web.preview.mode.v1');toggle(on);setReview(undefined);message('')}catch{message('浏览器未允许本机演示存储，未启用')}}
 function order(d:DemoDraft){try{if(!demo)throw Error('当前没有受信服务的下单权限');setReview(makeReview(d,models.find(m=>m.id===d.modelId)));message('')}catch(e){message(e instanceof Error?e.message:'不能形成报价')}}
 const finishLock=useRef(false)
 function confirm(){if(!review||finishLock.current||!demo)return;finishLock.current=true;try{acceptReview(review);setReview(undefined);rev(x=>x+1);go('tasks')}catch(e){message(e instanceof Error?e.message:'演示存储失败；未发起服务请求')}finally{finishLock.current=false}}
 const editor=['create','models'].includes(route), legacy=legacyDestination[route]!==undefined
 return <div className={'kw-site kw-'+theme} data-device={opts.device||'unknown'}><button className="kw-skip" onClick={()=>document.getElementById('kw-main')?.focus()}>跳至内容</button>
 <div className="kw-strip">创作空间 · 本机项目可编辑和导出。真实模型价格及账务仅以获授权的 KejiCode 服务为准。</div>
 <header className="kw-header" onKeyDown={e=>{if(mobile&&e.key==='Escape'){e.preventDefault();menu(false);navButton.current?.focus()}}} onBlur={e=>{if(mobile&&!e.currentTarget.contains(e.relatedTarget))menu(false)}}><a className="kw-brand" href="#/home" aria-label="KejiCode Studio 首页" onClick={followMenu}><b>K</b><span>KejiCode <em>Studio</em></span></a>
 <nav id="kw-primary-nav" ref={navRef} aria-label="网站主导航" className={mobile?'open':''}>{navbar.map(r=><a key={r} href={'#/'+r} aria-current={route===r?'page':undefined} onClick={followMenu}>{webLabels[r]}</a>)}</nav>
 <div className="kw-header-ops"><button className="kw-mini" aria-label="站点说明" aria-expanded={ann} onClick={()=>announcements(!ann)}>说明</button><button className="kw-icon" aria-label={theme==='light'?'切换深色主题':'切换浅色主题'} onClick={()=>{const next=theme==='light'?'dark':'light';themes(next);try{localStorage.setItem('kc.web.appearance.v1',next)}catch{}}}>{theme==='light'?<Moon size={17}/>:<Sun size={17}/>}</button><a href="#/profile" className={route==='profile'?'kw-person current':'kw-person'} aria-current={route==='profile'?'page':undefined} onClick={followMenu}>个人中心</a><button ref={navButton} aria-controls="kw-primary-nav" aria-expanded={mobile} aria-label="展开或收起导航" className="kw-mobile-toggle" onClick={()=>menu(!mobile)}>{mobile?<X/>:<List/>}</button></div></header>
 {ann&&<aside className="kw-announce"><b>本次预览说明</b> 项目、作品和演示账务分别保存。真实跨设备同步、充值和计费尚未开放。<button onClick={()=>announcements(false)}>关闭说明</button></aside>}
 <div id="kw-main" ref={mainRef} role={editor||legacy||route==='dialogue'||route==='drama'?undefined:'main'} tabIndex={-1}><ErrorBoundary resetKey={route} fallback={(_,reset)=><section className="kw-panel" role="alert"><h2>这个页面没有正常打开</h2><p>没有触发新的订单。你可以保留工作区数据，重试或回到首页。</p><button onClick={reset}>重试当前页面</button><button onClick={()=>go('home')}>回到首页</button></section>}>{route==='home'&&<WebDiscover go={go} projects={workspace.projects} onResume={id=>{const ok=onOpenProject(id);if(ok)go('projects');return ok}}/>}
 {editor&&<section className="kw-editor"><div className="kw-network-note">{demo?<><b>本机流程演示</b> · 无真实调用、无扣费。<button onClick={()=>go('tasks')}>查看演示记录</button><button onClick={()=>setDemo(false)}>返回本站目录</button></>:<><b>本站只读目录</b> · 按需读取当前会话的分组、模型与售价；不自动生成。<button onClick={()=>setDemo(true)}>开启本机演示目录</button></>}</div>
 <Suspense fallback={<p className="kw-opening" role="status">正在打开创作台…</p>}><WebCreator mode={route==='models'?'models':'create'} authorizedCatalog={!demo} catalog={demo?models:[]} prefill={prefill} onReview={order} onCanvasDraft={s=>{setCanvasDraft(s);go('canvas')}} onModeChange={m=>go(m)} imageWorks={workspace.works} onSaveImageWork={onCopyAsset} assets={workspace.works.map(w=>({id:w.id,label:w.prompt.slice(0,120)||'未命名作品',kind:w.kind===1?'image':w.kind===2?'video':'text'}))} onNavigate={r=>go(r==='status'?'profile':r)} /></Suspense>
</section>}
 {route==='reference'&&<Suspense fallback={<p className="kw-opening" role="status">正在打开本机参考分析…</p>}><WebReference onBrief={s=>{refill({id:crypto.randomUUID(),text:s});go('create')}}/></Suspense>}
 {route==='profile'&&<Suspense fallback={<p className="kw-opening" role="status">正在打开个人中心…</p>}><WebAccount workspace={workspace}/></Suspense>}
 {route==='canvas'&&<Suspense fallback={<p className="kw-opening" role="status">正在打开画布…</p>}><WebCanvas draftPrompt={canvasDraft} outputProjects={workspace.projects} onSaveRunWork={onCopyAsset} onOpenRunProject={id=>{const ok=onOpenProject(id);if(ok)go('projects');return ok}} taskHandoff={taskHandoff} onDismissTaskHandoff={()=>setTaskHandoff(undefined)} onUsePrompt={s=>{refill({id:crypto.randomUUID(),text:s});go('create')}}/></Suspense>}
 {route==='drama'&&<Suspense fallback={<p className="kw-opening" role="status">正在打开导演工具…</p>}><WebDirector importedDraft={directorDraft} onDismissDraft={()=>setDirectorDraft(undefined)} onCreateProject={p=>{const ok=onProject(p);if(ok)go('projects');return ok}} onOpenWorkshop={()=>go('projects')}/></Suspense>}
 {route==='tasks'&&!demo&&<Suspense fallback={<p className="kw-opening" role="status">正在打开任务回执…</p>}><WebTaskReceipts onCanvasTask={handoffTask}/></Suspense>}
 {route==='tasks'&&!demo&&<Suspense fallback={<p className="kw-opening" role="status">正在打开本机媒体测试…</p>}><WebMediaLab workspace={workspace} onCopy={onCopyAsset} onCanvasTask={handoffTask}/></Suspense>}
 {route==='tasks'&&<WebDemoDesk enabled={demo} revision={revision} onExit={()=>setDemo(false)} onCanvasTask={handoffTask}/>}
 {route==='dialogue'&&<Suspense fallback={<p className="kw-opening" role="status">正在打开对话创作…</p>}><WebDialogue onUseDraft={s=>{refill({id:crypto.randomUUID(),text:s});go('create')}} onUseDirector={s=>{setDirectorDraft({id:crypto.randomUUID(),text:s});go('drama')}}/></Suspense>}
 {route==='skills'&&<Suspense fallback={<p className="kw-opening" role="status">正在打开技能库…</p>}><WebSkills onUse={s=>{refill({id:crypto.randomUUID(),text:s});go('create')}}/></Suspense>}
 {route==='help'&&<WebHelp go={go}/>}
 {legacy&&route!=='drama'&&<div className="kw-existing"><CutTimelineWeb.Provider value={true}>{existing}</CutTimelineWeb.Provider></div>}
 {route==='assets'&&<Suspense fallback={<p className="kw-opening" role="status">正在打开私有素材库…</p>}><WebAssetVault workspace={workspace} onCopy={onCopyAsset} onText={s=>{refill({id:crypto.randomUUID(),text:s});go('create')}}/></Suspense>}
 {route==='projects'&&<Suspense fallback={<p className="kw-opening" role="status">正在打开分镜交接…</p>}><WebShotDraft projects={workspace.projects} onUsePrompt={s=>{refill({id:crypto.randomUUID(),text:s});go('create')}}/></Suspense>}
 {route==='projects'&&<Suspense fallback={<p className="kw-opening" role="status">正在打开账户工程…</p>}><WebProjectVault workspace={workspace} onRestore={onRestore}/></Suspense>}
 {error&&<p className="kw-alert" role="alert">{error}</p>}
 {review&&<WebReviewDialog value={review} error={error} cancel={()=>{setReview(undefined);message('')}} confirm={confirm}/>}</ErrorBoundary></div>
 <footer className="kw-footer"><b>KejiCode Studio</b><div>{(['help','skills','inspiration','profile','tasks'] as const).map(r=><a key={r} href={'#/'+r}>{webLabels[r]}</a>)}</div></footer></div>
}

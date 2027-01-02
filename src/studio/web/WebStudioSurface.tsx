import {lazy,Suspense,useCallback,useEffect,useRef,useState,type ComponentType,type ReactNode} from 'react'
import {List,X,ArrowRight,Sun,Moon,ArrowLeft} from '@phosphor-icons/react'
import type {Workspace} from '../workspace'
import type {StudioProject} from '../workflows'
import useMediaQuery from './vendor/videofly/use-media-query'
import {WebDiscover} from './WebDiscover'
import {WebDemoDesk} from './WebDemoDesk'
import {ErrorBoundary} from '../../client/app/ErrorBoundary'
import {WebReviewDialog} from './WebReviewDialog'
import {WebHelp} from './WebHelp'
import {readWebRoute,webLabels,legacyDestination,type WebRoute} from './webRoutes'
import {makeReview,acceptReview,type DemoDraft,type RehearsalReview} from './webRehearsal'
import './webStudio.css'
const WebReference=lazy(()=>import('./WebReferenceDesk').then(x=>({default:x.WebReferenceDesk})))
const WebCreator=lazy(()=>import('./WebCreatorDesk'))
type CanvasProps={onUsePrompt?:(s:string)=>void}
const canvasParts=import.meta.glob<{WebCanvasDesk:ComponentType<CanvasProps>}>('./WebCanvasDesk.tsx');const canvasLoad=canvasParts['./WebCanvasDesk.tsx'];const WebCanvas=canvasLoad?lazy(()=>canvasLoad().then(x=>({default:x.WebCanvasDesk}))):undefined
type DirectorProps={onCreateProject:(p:StudioProject)=>boolean;onOpenWorkshop:()=>void}
const directorParts=import.meta.glob<{WebDirectorDesk:ComponentType<DirectorProps>}>('./WebDirectorDesk.tsx');const directorLoad=directorParts['./WebDirectorDesk.tsx'];const WebDirector=directorLoad?lazy(()=>directorLoad().then(x=>({default:x.WebDirectorDesk}))):undefined
const WebProfile=lazy(()=>import('../WebProfileDesk').then(x=>({default:x.WebProfileDesk})))
type Props={workspace:Workspace;onTool:(route:WebRoute)=>void;onProject:(p:StudioProject)=>boolean;existing:ReactNode}
const navbar:WebRoute[]=['home','create','drama','canvas','models','projects','assets','tasks']
function sessionDemo(){try{return sessionStorage.getItem('kc.web.preview.mode.v1')==='on'}catch{return false}}
function themeOf(){try{return localStorage.getItem('kc.web.appearance.v1')==='dark'?'dark':'light'}catch{return 'light'}}
export function WebStudioSurface({workspace,onTool,onProject,existing}:Props){
 const [route,change]=useState<WebRoute>(()=>readWebRoute(location.hash)),[mobile,menu]=useState(false),[theme,themes]=useState(themeOf),[ann,announcements]=useState(false)
 const [demo,toggle]=useState(sessionDemo),[review,setReview]=useState<RehearsalReview>(),[error,message]=useState(''),[revision,rev]=useState(0)
 const [models,setCatalog]=useState<import('./WebCreatorDesk').WebModel[]>([]),[prefill,refill]=useState<{id:string;text:string}>()
 const callback=useRef(onTool);callback.current=onTool
 const opts=useMediaQuery()
 useEffect(()=>{const listen=()=>{const r=readWebRoute(location.hash);change(r);menu(false);announcements(false);setReview(undefined);message('');if(legacyDestination[r]!==undefined)callback.current(r);window.scrollTo(0,0)};listen();window.addEventListener('hashchange',listen);return()=>window.removeEventListener('hashchange',listen)},[])
 useEffect(()=>{let alive=true;if(demo)import('./WebCreatorDesk').then(m=>{if(alive)setCatalog(m.createDemoWebCatalog().map(r=>r.invokable?{...r,billing:{basis:r.kind==='video'?'second' as const:'item' as const,amount:1,unit:'演示单位（无现金价值）'}}:r))}).catch(()=>{if(alive)message('演示目录加载失败；没有发送模型请求')});else setCatalog([]);return()=>{alive=false}},[demo])
 const go=useCallback((r:WebRoute)=>{menu(false);announcements(false);if(readWebRoute(location.hash)===r){if(legacyDestination[r]!==undefined)callback.current(r);window.scrollTo(0,0)}else location.hash='/'+r},[])
 function setDemo(on:boolean){try{if(on)sessionStorage.setItem('kc.web.preview.mode.v1','on');else sessionStorage.removeItem('kc.web.preview.mode.v1');toggle(on);setReview(undefined);message('')}catch{message('浏览器未允许本机演示存储，未启用')}}
 function order(d:DemoDraft){try{if(!demo)throw Error('当前没有受信服务的下单权限');setReview(makeReview(d,models.find(m=>m.id===d.modelId)));message('')}catch(e){message(e instanceof Error?e.message:'不能形成报价')}}
 const finishLock=useRef(false)
 function confirm(){if(!review||finishLock.current||!demo)return;finishLock.current=true;try{acceptReview(review);setReview(undefined);rev(x=>x+1);go('tasks')}catch(e){message(e instanceof Error?e.message:'演示存储失败；未发起服务请求')}finally{finishLock.current=false}}
 const editor=['create','models'].includes(route), legacy=legacyDestination[route]!==undefined
 return <div className={'kw-site kw-'+theme} data-device={opts.device||'unknown'}><button className="kw-skip" onClick={()=>document.getElementById('kw-main')?.focus()}>跳至内容</button>
 <div className="kw-strip">创作空间 · 本机项目可编辑和导出。真实模型价格及账务仅以获授权的 KejiCode 服务为准。</div>
 <header className="kw-header"><a className="kw-brand" href="#/home" aria-label="KejiCode Studio 首页"><b>K</b><span>KejiCode <em>Studio</em></span></a>
 <nav aria-label="网站主导航" className={mobile?'open':''}>{navbar.map(r=><a key={r} href={'#/'+r} aria-current={route===r?'page':undefined} onClick={()=>menu(false)}>{webLabels[r]}</a>)}</nav>
 <div className="kw-header-ops"><button className="kw-mini" aria-label="站点说明" aria-expanded={ann} onClick={()=>announcements(!ann)}>说明</button><button className="kw-icon" aria-label={theme==='light'?'切换深色主题':'切换浅色主题'} onClick={()=>{const next=theme==='light'?'dark':'light';themes(next);try{localStorage.setItem('kc.web.appearance.v1',next)}catch{}}}>{theme==='light'?<Moon size={17}/>:<Sun size={17}/>}</button><a href="#/profile" className={route==='profile'?'kw-person current':'kw-person'}>个人中心</a><button aria-expanded={mobile} aria-label="展开或收起导航" className="kw-mobile-toggle" onClick={()=>menu(!mobile)}>{mobile?<X/>:<List/>}</button></div></header>
 {ann&&<aside className="kw-announce"><b>本次预览说明</b> 项目、作品和演示账务分别保存。真实跨设备同步、充值和计费尚未开放。<button onClick={()=>announcements(false)}>关闭说明</button></aside>}
 <div id="kw-main" tabIndex={-1}><ErrorBoundary resetKey={route} fallback={(_,reset)=><section className="kw-panel" role="alert"><h2>这个页面没有正常打开</h2><p>没有触发新的订单。你可以保留工作区数据，重试或回到首页。</p><button onClick={reset}>重试当前页面</button><button onClick={()=>go('home')}>回到首页</button></section>}>{route==='home'&&<WebDiscover go={go}/>}
 {editor&&<section className="kw-editor"><div className="kw-network-note">{demo?<><b>本机流程演示</b> · 无真实调用、无扣费。<button onClick={()=>go('tasks')}>查看演示记录</button></>:<><b>真实站点尚未授权</b> · 未取得目录或费用，不会提交。<button onClick={()=>setDemo(true)}>开启本机演示目录</button></>}</div>
 <Suspense fallback={<p role="status">正在打开创作台…</p>}><WebCreator mode={route==='models'?'models':'create'} catalog={models} prefill={prefill} onReview={order} onModeChange={m=>go(m)} onNavigate={go} /></Suspense>
</section>}
 {route==='reference'&&<Suspense fallback={<p>正在打开本机参考分析…</p>}><WebReference onBrief={s=>{refill({id:crypto.randomUUID(),text:s});go('create')}}/></Suspense>}
 {route==='profile'&&<Suspense fallback={<p>正在打开个人中心…</p>}><WebProfile workspace={workspace} onConnect={()=>go('settings')}/></Suspense>}
 {route==='canvas'&&!WebCanvas&&<section className="kw-panel"><h1>无限画布</h1><p>当前构建未包含画布组件；原有项目未受影响。</p><button onClick={()=>go('projects')}>返回项目工坊</button></section>}
 {route==='canvas'&&WebCanvas&&<Suspense fallback={<p>正在打开画布…</p>}><WebCanvas onUsePrompt={s=>{refill({id:crypto.randomUUID(),text:s});go('create')}}/></Suspense>}
 {route==='drama'&&WebDirector&&<Suspense fallback={<p>正在打开导演工具…</p>}><WebDirector onCreateProject={p=>{const ok=onProject(p);if(ok)go('projects');return ok}} onOpenWorkshop={()=>go('projects')}/></Suspense>}
 {route==='drama'&&!WebDirector&&<section className="kw-panel kw-drama"><small>STORY ROOM</small><h1>短剧片场</h1><p>在下方选择 AI 视频工坊，编辑剧本、镜头、参考素材和字幕。可输出本机无声样片，不等于模型已生成成片。</p></section>}
 {route==='tasks'&&<WebDemoDesk enabled={demo} revision={revision} onExit={()=>setDemo(false)}/>}
 {route==='help'&&<WebHelp go={go}/>}
 {legacy&&(route!=='drama'||!WebDirector)&&<div className="kw-existing">{existing}</div>}
 {error&&<p className="kw-alert" role="alert">{error}</p>}
 {review&&<WebReviewDialog value={review} error={error} cancel={()=>{setReview(undefined);message('')}} confirm={confirm}/>}</ErrorBoundary></div>
 <footer className="kw-footer"><b>KejiCode Studio</b><div>{(['help','inspiration','profile','tasks'] as const).map(r=><a key={r} href={'#/'+r}>{webLabels[r]}</a>)}</div></footer></div>
}
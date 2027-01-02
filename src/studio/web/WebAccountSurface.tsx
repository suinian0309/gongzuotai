import {useCallback,useEffect,useRef,useState} from 'react'
import type {Workspace} from '../workspace'
import {WebProfileDesk} from '../WebProfileDesk'
import {loadWebAccountProfile,type WebAccountLoadResult,type WebAccountLoadStatus} from './webAccountClient'

const captions:Record<WebAccountLoadStatus|'loading',string>={
 loading:'正在向本站读取账户状态…',ready:'已按当前本站会话读取账户。', 'signed-out':'此浏览器尚未登录本站。',
 expired:'本站会话已过期。',unavailable:'本入口尚未注册 Web 登录；不需要在这里输入 API Key。',
 offline:'设备离线，已隐藏上次的账户资料。','network-error':'无法连接本站，未保留旧账户资料。',
 'service-error':'账户服务暂时不可用。','invalid-response':'本站返回的账户资料未通过校验。',aborted:'读取已取消。'}
export function WebAccountSurface({workspace}:{workspace:Workspace}){
 const [value,set]=useState<WebAccountLoadResult|undefined>(),[status,state]=useState<WebAccountLoadStatus|'loading'>('loading')
 const current=useRef<AbortController>(),epoch=useRef(0)
 const clear=useCallback(()=>{epoch.current++;current.current?.abort();current.current=undefined;set(undefined)},[])
 const refresh=useCallback(()=>{clear();const generation=epoch.current,ctrl=new AbortController();current.current=ctrl;state('loading')
  void loadWebAccountProfile(ctrl.signal).then(v=>{if(!ctrl.signal.aborted&&epoch.current===generation){set(v);state(v.status)}},()=>{if(!ctrl.signal.aborted&&epoch.current===generation)state('network-error')})
 },[clear])
 useEffect(()=>{refresh();const onVis=()=>{if(document.visibilityState==='hidden'){clear();state('aborted')}else refresh()}
  const off=()=>{clear();state('offline')};const pagehide=()=>{clear();state('aborted')};const pageshow=(e:PageTransitionEvent)=>{if(e.persisted)refresh()}
  document.addEventListener('visibilitychange',onVis);window.addEventListener('offline',off);window.addEventListener('pagehide',pagehide);window.addEventListener('pageshow',pageshow)
  return()=>{epoch.current++;current.current?.abort();document.removeEventListener('visibilitychange',onVis);window.removeEventListener('offline',off);window.removeEventListener('pagehide',pagehide);window.removeEventListener('pageshow',pageshow)}
 },[clear,refresh])
 // The account's verified expiry is also the deadline of the outer status
 // and sign-in action, not just the nested profile cards. Expiry clears the
 // in-memory snapshot without another network request. Long-lived sessions
 // reschedule rather than overflowing the browser's timeout range.
 useEffect(()=>{if(value?.status!=='ready')return;const expiry=value.snapshot.account?.expiresAt
  if(typeof expiry!=='number'||!Number.isSafeInteger(expiry))return
  const generation=epoch.current;let timer:ReturnType<typeof setTimeout>|undefined
  const expire=()=>{if(generation!==epoch.current)return;const left=expiry-Date.now();if(left<=0){clear();state('expired')}else timer=setTimeout(expire,Math.min(2147483647,left+1))}
  expire();return()=>{if(timer!==undefined)clearTimeout(timer)}
 },[value,clear])
 return <><section className="kw-profile-status" aria-label="本站账户连接"><div role="status">{captions[status]}</div><button type="button" onClick={refresh} disabled={status==='loading'}>重新读取账户</button>{(status==='signed-out'||status==='expired'||status==='ready')&&<a href="/studio/identity">{status==='ready'?'管理本站登录会话':'前往本站登录'}</a>}</section>
 <WebProfileDesk snapshot={value?.snapshot} workspace={value?.status==='ready'?undefined:workspace}/></>
}
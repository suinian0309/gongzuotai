import {createRoot} from 'react-dom/client'
import {Studio} from '../src/studio/Studio'
import type {WorkspaceHostTransport} from '../src/studio/workspace'
import type {Transport, Result} from '../src/studio/gateway'

declare global {
  interface Window {
    studio?: {send:Transport;workspaceGet?:WorkspaceHostTransport['get'];workspaceSave?:WorkspaceHostTransport['save']}
    StudioAndroid?: {send:(data:string)=>void}
    studioReply:(error:string,data:Result)=>void
  }
}
const send:Transport = request => {
  if (window.studio) return window.studio.send(request)
  if (!window.StudioAndroid){
    if(location.hostname!=='127.0.0.1'||location.protocol!=='http:')throw Error('请使用 Studio 本机服务或客户端')
    return fetch('/studio/send',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'omit',redirect:'error',
      body:JSON.stringify(request)}).then(response=>{
        if(!response.ok)throw Error('本机中转 HTTP '+response.status)
        return response.json() as Promise<Result>
      })
  }
  return new Promise((resolve,reject)=>{
    window.studioReply=(error,data)=>error?reject(Error(error)):resolve(data)
    window.StudioAndroid!.send(JSON.stringify(request))
  })
}
const native=window.studio
const workspaceHost:WorkspaceHostTransport|undefined=native?.workspaceGet&&native.workspaceSave
  ?{get:native.workspaceGet,save:native.workspaceSave}:undefined
createRoot(document.getElementById('root')!).render(<Studio send={send} workspaceHost={workspaceHost} webSurface={!native && !window.StudioAndroid && /^https?:$/.test(location.protocol)}/>)

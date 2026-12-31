import {createRoot} from 'react-dom/client'
import {Studio} from '../src/studio/Studio'
import type {Transport, Result} from '../src/studio/gateway'

declare global {
  interface Window {
    studio?: {send:Transport}
    StudioAndroid?: {send:(data:string)=>void}
    studioReply:(error:string,data:Result)=>void
  }
}
const send:Transport = request => {
  if (window.studio) return window.studio.send(request)
  if (!window.StudioAndroid) throw Error('请从客户端打开')
  return new Promise((resolve,reject)=>{
    window.studioReply=(error,data)=>error?reject(Error(error)):resolve(data)
    window.StudioAndroid!.send(JSON.stringify(request))
  })
}
createRoot(document.getElementById('root')!).render(<Studio send={send}/>)

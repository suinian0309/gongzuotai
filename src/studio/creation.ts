export type VideoOptions = {seconds:string; ratio:string; resolution:string; audio:string}
export const defaultVideo:VideoOptions={seconds:'',ratio:'',resolution:'',audio:''}
export const ratios=['16:9','9:16','1:1','4:3','3:4','21:9','adaptive']
export const resolutions=['480p','720p','1080p']
export function videoBody(model:string,prompt:string,options:VideoOptions){
  const body:Record<string,unknown>={model,prompt}
  if(model!=='wan3.0-video')return body
  const {seconds,ratio,resolution,audio}=options
  if(seconds){
    if(!/^([2-9]|[12]\d|30)$/.test(seconds))throw Error('视频时长须为 2 至 30 的整数秒')
    body.seconds=Number(seconds)
  }
  if(ratio){
    if(!ratios.includes(ratio))throw Error('不支持的画幅')
    body.aspect_ratio=ratio
  }
  if(resolution){
    if(!resolutions.includes(resolution))throw Error('不支持的分辨率')
    body.resolution=resolution
  }
  if(audio)body.audio=audio==='on'
  return body
}
export function imageBody(model:string,prompt:string,size:string,quality:string){
  return {model,prompt,size,n:1,response_format:'b64_json',
    ...(/^gpt-image-/i.test(model)&&quality?{quality}:{})}
}

import {audioIssues,audioLabel,audioName,cutAudioLimits,type CutAudioLane,type CutAudioSource} from './cutAudio'
import {ms,type CutShot} from './cutTimeline'

export type CutAudioAsset={source:CutAudioSource;buffer:AudioBuffer}
export type AudioEvent={atMs:number;inMs:number;durationMs:number;gain:number;buffer:AudioBuffer}
export const pcmBytes=(a:CutAudioAsset)=>a.buffer.length*a.buffer.numberOfChannels*4
function timed<T>(work:Promise<T>,signal:AbortSignal,message:string,timeout=12000):Promise<T>{
 return new Promise((resolve,reject)=>{
  if(signal.aborted){void work.catch(()=>{});reject(Error('已取消'));return}
  const finish=()=>{clearTimeout(timer);signal.removeEventListener('abort',abort)}
  const abort=()=>{finish();reject(Error('已取消'))}
  const timer=setTimeout(()=>{finish();reject(Error(message))},timeout)
  signal.addEventListener('abort',abort,{once:true})
  work.then(v=>{finish();resolve(v)},e=>{finish();reject(e)})
 })
}
/** Validate format, duration and channels before retaining decoded PCM. */
export async function decodeCutAudio(file:File,signal:AbortSignal):Promise<CutAudioAsset>{
 if(!file.size||file.size>cutAudioLimits.fileBytes||!(/\.(wav|mp3|m4a|ogg|webm|flac)$/i.test(file.name)))throw Error('请选择 16 MiB 内本地 WAV、MP3、M4A、OGG、WebM 或 FLAC 音频。')
 if(!globalThis.crypto?.subtle||!globalThis.AudioContext)throw Error('本地音轨需要支持 Web Audio 的 HTTPS 浏览器或 localhost。')
 const audio=document.createElement('audio'),url=URL.createObjectURL(file);audio.preload='metadata'
 let ctx:AudioContext|undefined
 try{
  await timed(new Promise<void>((resolve,reject)=>{audio.onloadedmetadata=()=>resolve();audio.onerror=()=>reject(Error('浏览器无法读取该音频'));audio.src=url}),signal,'音频元数据读取超时')
  if(!Number.isFinite(audio.duration)||audio.duration*1000<cutAudioLimits.minClipMs||audio.duration*1000>cutAudioLimits.sourceMs+2)throw Error('本地声音需要 0.05–180 秒的有效可读时长。')
  ctx=new AudioContext({sampleRate:cutAudioLimits.sampleRate})
  const bytes=await file.arrayBuffer()
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('')
  const buffer=await timed(ctx.decodeAudioData(bytes),signal,'本地音频解码超时',20000)
  const durationMs=Math.floor(buffer.duration*1000)
  if(durationMs<cutAudioLimits.minClipMs||durationMs>cutAudioLimits.sourceMs||buffer.numberOfChannels<1||buffer.numberOfChannels>2||buffer.length*buffer.numberOfChannels*4>cutAudioLimits.pcmBytes)throw Error('仅支持不超过 180 秒的单声道或双声道源。')
  if(signal.aborted)throw Error('已取消')
  return {source:{name:audioName(file.name),bytes:file.size,durationMs,digest},buffer}
 }finally{audio.onloadedmetadata=null;audio.onerror=null;audio.removeAttribute('src');audio.load();URL.revokeObjectURL(url);if(ctx&&ctx.state!=='closed')void ctx.close().catch(()=>{})}
}
export function localAudioPlan(shots:CutShot[],assets:ReadonlyMap<string,CutAudioAsset>):AudioEvent[]{
 let offset=0;const events:AudioEvent[]=[]
 for(const shot of shots){const lanes=shot.cutTrack?.audio||[],len=ms(shot),bad=audioIssues(lanes,len)
  if(bad.length)throw Error(shot.title+'：'+bad.join('、'))
  for(const lane of lanes){if(lane.gain===0)continue
   const asset=assets.get(lane.source.digest)
   if(!asset||asset.source.durationMs<lane.inMs+lane.durationMs)throw Error(shot.title+'：请重新选择'+audioLabel(lane.kind)+'原音频。')
   events.push({atMs:offset+lane.atMs,inMs:lane.inMs,durationMs:lane.durationMs,gain:lane.gain/100,buffer:asset.buffer})
  }
  offset+=len
 }
 return events
}
export async function activateAudioContext(ctx:AudioContext,signal:AbortSignal){
 if(ctx.state!=='running')await timed(ctx.resume(),signal,'浏览器未允许启动声音，请重新点击播放。',5000)
 if(ctx.state!=='running')throw Error('浏览器未允许启动声音。')
}
export function mixEvents(ctx:BaseAudioContext,output:AudioNode,events:AudioEvent[],fromMs:number,clock=ctx.currentTime){
 const handles:{source:AudioBufferSourceNode;gain:GainNode}[]=[]
 try{for(const e of events){const consumed=Math.max(0,fromMs-e.atMs),remaining=e.durationMs-consumed
  if(remaining<=0||e.gain===0)continue
  const source=ctx.createBufferSource(),gain=ctx.createGain()
  source.buffer=e.buffer;gain.gain.value=e.gain;source.connect(gain).connect(output);handles.push({source,gain})
  source.start(clock+Math.max(0,e.atMs-fromMs)/1000,(e.inMs+consumed)/1000,remaining/1000)
 }}catch(e){stopMix(handles);throw e}
 return handles
}
/** Produce one continuous bounded PCM bed, including intended silence between lanes. */
export async function renderCutAudio(events:AudioEvent[],durationMs:number,signal:AbortSignal){
 const context=new OfflineAudioContext(2,Math.ceil(durationMs*cutAudioLimits.sampleRate/1000),cutAudioLimits.sampleRate)
 const handles=mixEvents(context,context.destination,events,0,0)
 try{return await timed(context.startRendering(),signal,'声音混合超时',20000)}
 finally{stopMix(handles)}
}
function stopMix(handles:ReturnType<typeof mixEvents>){for(const {source,gain} of handles){try{source.stop()}catch{}source.disconnect();gain.disconnect()}}
/** One local monitor; playback and independent auditions cannot overlap. */
export class CutAudioMonitor{
 private ctx:AudioContext|undefined
 private handles:ReturnType<typeof mixEvents>=[]
 kind:'preview'|'audition'|undefined
 private key=''
 private at=0
 private clock=0
 async prepare(signal=new AbortController().signal){
  if(!this.ctx||this.ctx.state==='closed')this.ctx=new AudioContext({sampleRate:cutAudioLimits.sampleRate})
  await activateAudioContext(this.ctx,signal)
 }
 stop(){stopMix(this.handles);this.handles=[];this.kind=undefined;this.key=''}
 close(){this.stop();if(this.ctx&&this.ctx.state!=='closed')void this.ctx.close().catch(()=>{});this.ctx=undefined}
 sync(events:AudioEvent[],key:string,atMs:number){const ctx=this.ctx;if(!ctx||ctx.state!=='running')throw Error('声音预览尚未启用')
  if(this.kind==='preview'&&this.key===key&&Math.abs(this.at+(ctx.currentTime-this.clock)*1000-atMs)<160)return
  this.stop();this.kind='preview';this.key=key;this.at=atMs;this.clock=ctx.currentTime;this.handles=mixEvents(ctx,ctx.destination,events,atMs,this.clock)
 }
 audition(lane:CutAudioLane,asset:CutAudioAsset,finished?:()=>void){
  const ctx=this.ctx;if(!ctx||ctx.state!=='running')throw Error('浏览器未允许声音试听')
  this.stop();this.kind='audition';const handles=mixEvents(ctx,ctx.destination,[{atMs:0,inMs:lane.inMs,durationMs:lane.durationMs,gain:lane.gain/100,buffer:asset.buffer}],0);this.handles=handles
  if(handles[0])handles[0].source.onended=()=>{if(this.handles===handles&&this.kind==='audition'){this.stop();finished?.()}}
 }
}

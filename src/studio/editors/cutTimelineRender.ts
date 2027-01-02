import {cutLimits,issues,ms,type CutShot,type CutSource} from './cutTimeline'
import {activateAudioContext,localAudioPlan,renderCutAudio,type CutAudioAsset} from './cutAudioRender'
import {cutAudioLimits} from './cutAudio'
import {webmSupport,wrapCardText} from './silentAnimatic'
import {finalizeChromiumWebm} from './webmPreviewDuration'

function onEvent(el:HTMLVideoElement,name:string,action:()=>void,signal:AbortSignal){
 return new Promise<void>((resolve,reject)=>{
  let done=false
  function settle(err?:Error){if(done)return;done=true;clearTimeout(timer);el.removeEventListener(name,ok);el.removeEventListener('error',bad);signal.removeEventListener('abort',cancel);err?reject(err):resolve()}
  const ok=()=>settle(),bad=()=>settle(Error('本地视频解码失败')),cancel=()=>settle(Error('已取消'))
  const timer=setTimeout(()=>settle(Error('浏览器读取本地视频超时')),12000)
  if(signal.aborted){cancel();return}
  signal.addEventListener('abort',cancel,{once:true});el.addEventListener(name,ok,{once:true});el.addEventListener('error',bad,{once:true})
  try{action()}catch(e){settle(e instanceof Error?e:Error('本地解码失败'))}
 })
}
async function openLocal(blob:Blob,signal:AbortSignal){
 const video=document.createElement('video'),url=URL.createObjectURL(blob)
 video.muted=true;video.playsInline=true;video.preload='auto'
 const close=()=>{video.pause();video.removeAttribute('src');video.load();URL.revokeObjectURL(url)}
 try{await onEvent(video,'loadeddata',()=>{video.src=url},signal)
 if(!Number.isFinite(video.duration)||video.duration<=0||video.duration*1000>cutLimits.sourceMs||video.videoWidth<1||video.videoHeight<1||video.videoWidth*video.videoHeight>16e6)throw Error('视频须有可读时长与有效画面（最长两小时、1600万像素）')
 return {video,close}
 }catch(e){close();throw e}
}
/** Used only on files explicitly selected in the local browser. */
export async function identifyCutFile(file:File,signal:AbortSignal):Promise<CutSource>{
 if(!file.size||file.size>cutLimits.sourceBytes||!(/\.(webm|mp4|mov)$/i.test(file.name)))throw Error('请选择 64 MiB 以内本地 WebM、MP4 或 MOV。')
 if(!globalThis.crypto?.subtle)throw Error('本地原件核对需要 HTTPS 或 localhost。')
 const player=await openLocal(file,signal)
 try{const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer()))
 if(signal.aborted)throw Error('已取消')
 return {name:file.name.replace(/[\x00-\x1f\x7f]/g,' ').trim().slice(0,160),bytes:file.size,durationMs:Math.round(player.video.duration*1000),digest:Array.from(digest,n=>n.toString(16).padStart(2,'0')).join('')}
 }finally{player.close()}
}
export async function exportCutVideo(shots:CutShot[],files:ReadonlyMap<string,File>,signal:AbortSignal,progress:(pct:number)=>void,audioAssets?:ReadonlyMap<string,CutAudioAsset>):Promise<Blob>{
 const total=shots.reduce((n,s)=>n+ms(s),0),sound=audioAssets?localAudioPlan(shots,audioAssets):undefined
 if(sound&&!sound.length)throw Error('没有可播放的非静音本地声音轨；请选择静音导出或添加声音。')
 const mime=sound?(typeof MediaRecorder!=='undefined'&&['video/webm;codecs=vp8,opus','video/webm;codecs=vp9,opus'].find(m=>MediaRecorder.isTypeSupported(m))):webmSupport()
 if(!mime)throw Error(sound?'此浏览器不支持带 Opus 声音的 WebM 编码，请改用静音导出及剪辑清单。':'此浏览器不支持静音 WebM 编码，可导出字幕和剪辑清单。')
 if(!shots.length||shots.length>cutLimits.exportShots||total>cutLimits.exportMs)throw Error('本地导出支持 1–12 镜、总计不超过 60 秒。')
 if(document.hidden)throw Error('请保持当前窗口在前台。')
 for(const s of shots){const t=s.cutTrack;if(!t?.source||!files.has(t.source.digest))throw Error(s.title+'：请先重新选择本地原素材。');if(issues(s).length)throw Error(s.title+'：'+issues(s).join('、'))}
 const players:Awaited<ReturnType<typeof openLocal>>[]=[];let stream:MediaStream|undefined,audioCtx:AudioContext|undefined,destination:MediaStreamAudioDestinationNode|undefined,bed:AudioBuffer|undefined
 try{
  if(sound){audioCtx=new AudioContext({sampleRate:cutAudioLimits.sampleRate});await activateAudioContext(audioCtx,signal);destination=audioCtx.createMediaStreamDestination();bed=await renderCutAudio(sound,total,signal)}
  for(const s of shots){const t=s.cutTrack!,p=await openLocal(files.get(t.source!.digest)!,signal);players.push(p)
   if(t.inMs+ms(s)>Math.round(p.video.duration*1000))throw Error('实测素材时长与剪辑单不符')
   if(t.inMs)await onEvent(p.video,'seeked',()=>{p.video.currentTime=t.inMs/1000},signal)
  }
  const canvas=document.createElement('canvas');canvas.width=640;canvas.height=360;const ctx=canvas.getContext('2d',{alpha:false});if(!ctx)throw Error('Canvas 不可用')
  const paint=(index:number,localMs:number)=>{const v=players[index].video,f=Math.min(640/v.videoWidth,360/v.videoHeight),w=v.videoWidth*f,h=v.videoHeight*f
   ctx.fillStyle='#101010';ctx.fillRect(0,0,640,360);ctx.drawImage(v,(640-w)/2,(360-h)/2,w,h)
   const cue=shots[index].cutTrack!.cues.find(c=>c.startMs<=localMs&&localMs<c.endMs)
   if(cue){ctx.font='20px sans-serif';const lines=wrapCardText(ctx,cue.text,590,3);ctx.fillStyle='rgba(0,0,0,.78)';ctx.fillRect(0,360-lines.length*27-12,640,lines.length*27+12);ctx.fillStyle='#fff';ctx.textAlign='center';ctx.textBaseline='top';lines.forEach((l,i)=>ctx.fillText(l,320,360-lines.length*27-6+i*27))}
  }
  paint(0,0);stream=canvas.captureStream(25)
  if(destination)for(const track of destination.stream.getAudioTracks())stream.addTrack(track)
  if(stream.getAudioTracks().length!==(sound?1:0)||stream.getVideoTracks().length!==1)throw Error('输出流轨道数量不正确')
  const recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:1500000,...(sound?{audioBitsPerSecond:128000}:{})}),chunks:Blob[]=[]
  await new Promise<void>((resolve,reject)=>{
   let done=false,stopping=false,index=0,indexStart=0,elapsed=0,clock=0,priorTick=0,interval:number,deadline:number,bytes=0,audioStart=0
   const clean=()=>{clearInterval(interval);clearTimeout(deadline);signal.removeEventListener('abort',cancel);document.removeEventListener('visibilitychange',hidden)}
   const fail=(e:unknown)=>{if(done)return;done=true;clean();if(recorder.state!=='inactive')recorder.stop();reject(e)}
   const cancel=()=>fail(Error('已取消导出')),hidden=()=>{if(document.hidden)fail(Error('窗口转入后台，已取消以免丢帧'))}
   const play=(i:number)=>{void players[i].video.play().catch(fail)}
   recorder.ondataavailable=e=>{if(e.data.size){chunks.push(e.data);bytes+=e.data.size;if(bytes>24*1024*1024)fail(Error('输出超过 24 MiB'))}}
   recorder.onerror=()=>fail(Error('浏览器编码失败'))
   recorder.onstop=()=>{if(done)return;if(!stopping){fail(Error('录制提前结束'));return}done=true;clean();resolve()}
   signal.addEventListener('abort',cancel,{once:true});document.addEventListener('visibilitychange',hidden)
   if(signal.aborted||document.hidden){cancel();return}
   try{recorder.start(250);if(audioCtx&&destination&&bed){const source=audioCtx.createBufferSource();source.buffer=bed;source.connect(destination);audioStart=audioCtx.currentTime;source.start(audioStart)}play(0);clock=priorTick=performance.now();interval=window.setInterval(()=>{
    try{const now=performance.now();if(now-priorTick>450)throw Error('浏览器编码卡顿，请减少镜头或使用桌面浏览器');priorTick=now
    elapsed=now-clock
    if(audioCtx&&Math.abs((audioCtx.currentTime-audioStart)*1000-elapsed)>250)throw Error('音视频实时编码时钟偏差过大，未输出；请尝试桌面浏览器。')
    if(elapsed>=total){players[index].video.pause();if(sound&&elapsed<total+95)return;stopping=true;clearInterval(interval);recorder.stop();return}
    while(index<shots.length-1&&elapsed-indexStart>=ms(shots[index])){players[index].video.pause();indexStart+=ms(shots[index]);play(++index)}
    const local=elapsed-indexStart,v=players[index].video,expected=shots[index].cutTrack!.inMs+local
    if(Math.abs(v.currentTime*1000-expected)>450)throw Error('源素材解码未跟上时间线，未生成错位交付')
    paint(index,local);progress(Math.min(99,Math.round(elapsed/total*100)))
    }catch(e){fail(e)}
   },30);deadline=window.setTimeout(()=>fail(Error('导出超时')),total+10000)
   }catch(e){fail(e)}
  })
  const blob=await finalizeChromiumWebm(new Blob(chunks,{type:'video/webm'}),total)
  const check=await openLocal(blob,signal);try{
   if(check.video.videoWidth!==640||check.video.videoHeight!==360||Math.abs(check.video.duration*1000-total)>500)throw Error('本地成片无法核对时长或尺寸')
   if(sound){const capture=(check.video as HTMLVideoElement&{captureStream?:()=>MediaStream}).captureStream
    if(!capture)throw Error('此浏览器无法验证本地成片声音轨，请使用静音导出和剪辑清单。')
    const decoded=capture.call(check.video)
    try{
     if(decoded.getAudioTracks().length!==1){await check.video.play();await new Promise<void>(r=>setTimeout(r,220));check.video.pause()}
     if(decoded.getAudioTracks().length!==1)throw Error('成片声音轨验证失败，未交付。')
    }finally{decoded.getTracks().forEach(t=>t.stop())}
   }
  }finally{check.close()}
  progress(100);return blob
 }finally{players.forEach(p=>p.close());stream?.getTracks().forEach(t=>t.stop());destination?.stream.getTracks().forEach(t=>t.stop());if(audioCtx&&audioCtx.state!=='closed')void audioCtx.close().catch(()=>{})}
}

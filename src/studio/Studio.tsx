import {useEffect,useRef,useState} from 'react'
import {House,Image,VideoCamera,NotePencil,Gear,ArrowRight,ArrowLeft,Lightning,Folder,Key} from '@phosphor-icons/react'
import {endpoint,type Transport,type Result,type RequestData} from './gateway'
import {completedStatus,failedStatus,loadWorkspace,saveWorkspace,modelsForPage,modelKind,validTaskID,maxWorks,type Work,type VideoTask} from './workspace'
import {PromptGallery} from './PromptGallery'
import sheet from './templates.png?inline'
import css from './studio.css?raw'

const presets=[
  ['雪峰之旅','金色晨光中的小人物站在山谷，远处雪山与日出染成粉色，电影摄影质感。'],
  ['运动写真','银色运动墨镜与蓝色背景，发丝迎风飞舞，清爽的人像摄影。'],
  ['电商海报','白色极简香水瓶与浅灰色展台，自然漫射阳光，商业产品摄影。'],
  ['海岸公路','海岸公路上一辆银色老车行驶，航拍镜头，海面波光粼粼。'],
  ['云朵舞台','粉色毛绒玩偶搭配黄色花朵，在蓝色云朵里，立体潮玩质感。'],
  ['静谧庭院','墨绿色森林中的木屋，阳光透过树叶，水面倒影静谧。']
]
const titles=['首页','图片','视频','写作','作品','连接']
const icons=[House,Image,VideoCamera,NotePencil,Folder,Gear]
const featured=[0,3,4]
type Reference = NonNullable<RequestData['images']>[number]
function Artwork({index}:{index:number}) {
  return <span className="ks-art"><img alt={presets[index][0]} src={sheet} style={{transform:'translate('+ (index%2?-75:-25)+'%,'+(-(Math.floor(index/2)+0.5)*100/3)+'%)'}}/></span>
}
function safeMedia(value:string,kind:number){
  if(/^https:\/\//i.test(value)) return value
  if(kind===1 && /^data:image\/(png|jpeg|webp);base64,/.test(value)) return value
  if(kind===2 && value.startsWith('data:video/mp4;base64,')) return value
  throw Error('返回了不支持的媒体地址')
}
function toReference(file:File):Promise<Reference>{
  return new Promise((resolve,reject)=>{
    const reader=new FileReader()
    reader.onerror=()=>reject(Error('无法读取参考图'))
    reader.onload=()=>{
      const source=String(reader.result)
      const i=source.indexOf(',')
      if(i<0)return reject(Error('参考图格式不支持'))
      resolve({name:file.name,type:file.type,base64:source.slice(i+1)})
    }
    reader.readAsDataURL(file)
  })
}
function workID(){return typeof crypto!=='undefined'&&crypto.randomUUID?crypto.randomUUID():Date.now()+'-'+Math.random().toString(36).slice(2)}
export function Studio({send,legacy}:{send:Transport;legacy?:()=>void}){
  const [page,go]=useState(0),[hero,slide]=useState(0),[preset,setPreset]=useState(0)
  const [key,setKey]=useState(''),[models,setModels]=useState<string[]>([])
  const [chosen,choose]=useState<Record<number,string>>({}),[size,setSize]=useState('1536x1024')
  const [prompts,write]=useState<Record<number,string>>({})
  const [works,save]=useState<Work[]>([]),[current,view]=useState<Work>()
  const [notice,say]=useState(''),[busy,wait]=useState(false)
  const [task,setTask]=useState<VideoTask|null>(null),[tracking,setTracking]=useState(false)
  const [loaded,setLoaded]=useState(false),[storageReady,setStorageReady]=useState(false),[storageWarning,setStorageWarning]=useState('')
  const [references,setReferences]=useState<Reference[]>([]),[allModels,setAllModels]=useState(false)
  const [gallery,showGallery]=useState(false)
  const [back,returnTo]=useState(0)
  const locked=useRef(false); const fileInput=useRef<HTMLInputElement>(null)
  useEffect(()=>{
    let alive=true
    loadWorkspace().then(w=>{if(alive){save(w.works);setTask(w.task);setStorageReady(true)}})
      .catch(()=>{if(alive)setStorageWarning('本地作品库不可用，本次结果仅保存在当前会话。')})
      .finally(()=>{if(alive)setLoaded(true)})
    return ()=>{alive=false}
  },[])
  useEffect(()=>{
    if(loaded&&storageReady)saveWorkspace({works,task}).catch(()=>setStorageWarning('本地保存失败，请及时导出重要作品；已有作品不会被清空。'))
  },[works,task,loaded,storageReady])
  const prompt=prompts[page]||'',model=chosen[page]||'',dark=page===1||page===2
  const visibleModels=allModels?models:modelsForPage(models,page)
  const connect=()=>{if(page!==5)returnTo(page);showGallery(false);go(5);say('')}
  function open(n:number){
    if(n===5)return connect()
    say('');showGallery(false);go(n);view(undefined);setAllModels(false)
  }
  function apply(i:number,n=[3,5].includes(i)?2:1){
    setPreset(i);write(old=>({...old,[n]:presets[i][1]}));open(n)
  }
  async function chooseReferences(files:FileList|null){
    if(!files?.length){setReferences([]);return}
    const items=Array.from(files)
    if(items.length>4||items.some(f=>!['image/png','image/jpeg','image/webp'].includes(f.type)||f.size>4*1024*1024)||
      items.reduce((n,f)=>n+f.size,0)>8*1024*1024){
      say('最多4张 PNG、JPEG、WebP 参考图；每张最多4 MiB，合计最多8 MiB。');setReferences([]);return
    }
    try{setReferences(await Promise.all(items.map(toReference)));say('已选择 '+items.length+' 张参考图')}
    catch(e){setReferences([]);say(e instanceof Error?e.message:'读取参考图失败')}
  }
  async function run(op:'models'|'generate'|'check'){
    if(locked.current||!loaded)return
    if(!key.trim()){connect();say('请输入 API Key');return}
    if(op==='check'&&!task)return
    if(op==='generate'&&works.length>=maxWorks){say('作品库已达80项，请先导出并删除不需要的作品。');return}
    locked.current=true;wait(true);say('')
    let videoJob=task
    try{
      const ask:Transport=async q=>{
        const result=await send(q)
        if(result.error)throw Error('服务返回错误，请核对分组、模型权限及余额')
        return result
      }
      if(op==='models'){
        const res=await ask({op,key})
        const ids=Array.from(new Set((res.data||[]).flatMap(x=>x.id?[x.id]:[])))
        if(!ids.length)throw Error('没有可用模型，请检查密钥或分组')
        setModels(ids);say('已连接 · '+ids.length+' 个可用模型');return
      }
      const kind=op==='check'?2:page as 1|2|3
      const submittedPrompt=op==='check'?(task!.prompt):prompt
      let source=''
      if(kind===3){
        const res=await ask({op:'chat',key,body:{model,messages:[{role:'user',content:prompt}],stream:false}})
        source=res.choices?.[0]?.message?.content||''
      }else if(kind===1){
        const res=await ask({op:references.length?'edit':'image',key,body:{model,prompt,size,n:1,response_format:'b64_json'},...(references.length?{images:references}:{})})
        const img=res.data?.[0]
        source=img?.b64_json?'data:image/png;base64,'+img.b64_json:img?.url||''
      }else{
        if(op==='generate'&&task)throw Error('已有任务，请先完成或停止追踪后再处理')
        const res:Result=op==='check'?await ask({op:'status',key,id:task!.id})
          :await ask({op:'video',key,body:{model,prompt}})
        const status=res.status||'queued'
        if(failedStatus(status)){setTask(null);setTracking(false);throw Error('视频任务失败或已取消：'+status)}
        source=res.video_url||res.url||res.data?.[0]?.url||''
        const id=res.id||videoJob?.id
        if(!source&&id){
          if(!validTaskID(id))throw Error('服务器返回无效任务 ID')
          videoJob={id,prompt:submittedPrompt,model:op==='check'?task!.model:model,status}
          setTask(videoJob);setTracking(true)
          if(!completedStatus(status)){say('视频任务状态 · '+status+'，将自动查询');return}
          source=(await ask({op:'content',key,id})).url||''
        }
        if(source&&id&&validTaskID(id)){videoJob={id,prompt:submittedPrompt,model:op==='check'?task!.model:model,status};setTask(videoJob)}
      }
      if(!source)throw Error('服务未返回可识别作品')
      const work:Work={id:workID(),createdAt:Date.now(),kind,prompt:submittedPrompt,source:kind===1||kind===2?safeMedia(source,kind):source}
      save(old=>[work,...old]);if(kind===2){setTask(null);setTracking(false)};view(work);say('已加入本地作品库')
    }catch(e){
      if(op==='check'||videoJob)setTracking(false)
      say(e instanceof Error?e.message:'请求失败')
    }finally{locked.current=false;wait(false)}
  }
  // GET status only; never repeat creation on timeout or reload. On reopening,
  // a preserved task must be explicitly resumed with the user's current key.
  useEffect(()=>{
    if(!task||!tracking||!key||!models.length||busy)return
    const timer=setTimeout(()=>{void run('check')},8000)
    return ()=>clearTimeout(timer)
  },[task,tracking,key,models.length,busy])
  const nav=titles.map((t,i)=>{
    const Icon=icons[i]
    return <button disabled={busy} key={t} className={page===i?'sel':''} onClick={()=>open(i)}><Icon size={20}/>{t}</button>
  })
  const show=current?.kind===page?current:undefined
  const templates=(small=false)=><div className={small?'ks-strip':'ks-grid'}>{[2,1,4,3,0,5].map(i=>
    <button key={i} disabled={busy} onClick={()=>apply(i,small?page:undefined)}>
      <Artwork index={i}/>{!small&&<b>{presets[i][0]}</b>}
    </button>)}</div>
  const submit=page===2&&task
  function exportWork(w:Work){
    const android=(window as Window & {StudioAndroid?:{save:(s:string)=>void}}).StudioAndroid
    const file=new Blob([w.source],{type:'text/plain'})
    const reader=new FileReader()
    function download(uri:string){
      if(android)return android.save(uri)
      const a=document.createElement('a')
      a.href=uri
      const ext=w.kind===1?(uri.startsWith('data:image/jpeg')?'.jpg':uri.startsWith('data:image/webp')?'.webp':'.png'):w.kind===2?'.mp4':'.txt'
      a.download='Studio-'+Date.now()+ext
      a.click()
    }
    if(w.kind!==3)return download(w.source)
    reader.onload=()=>download(String(reader.result))
    reader.onerror=()=>say('无法导出文本')
    reader.readAsDataURL(file)
  }
  const exportButton=show&&(show.source.startsWith('https:')&&dark?
    <input aria-label="复制作品链接" value={show.source} readOnly onFocus={e=>e.target.select()}/>:
    <button onClick={()=>exportWork(show)}>保存到本地</button>)
  const form=<div className="ks-form">
    <h3>{titles[page]}生成</h3>
    <label>创作内容<textarea value={prompt} disabled={busy||!!submit} onChange={e=>write(old=>({...old,[page]:e.target.value}))} placeholder="请输入要创作的内容。" /></label>
    {page===1&&<button disabled={busy} onClick={()=>showGallery(true)}>提示词库</button>}
    {models.length?<><label>模型<select value={model} disabled={busy||!!submit} onChange={e=>choose({...chosen,[page]:e.target.value})}><option value="">选择可用模型</option>{visibleModels.map(m=><option value={m} key={m}>{m}{modelKind(m)==='unknown'?'（未分类，请确认）':''}</option>)}</select></label>
    <label className="ks-inline"><input type="checkbox" checked={allModels} disabled={busy||!!submit} onChange={e=>{setAllModels(e.target.checked);choose(old=>({...old,[page]:''}))}}/> 显示所有模型（分类由名称推断，以权限实际支持为准）</label></>:<button className="ks-action" onClick={connect}><Key/>连接 Kejicode</button>}
    {page===1&&<><label>尺寸<select value={size} onChange={e=>setSize(e.target.value)}>{['1536x1024','1024x1024','1024x1536'].map(x=><option key={x}>{x}</option>)}</select></label>
      <label>参考图 / 图像编辑<input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp" multiple disabled={busy} onChange={e=>void chooseReferences(e.target.files)}/></label>
      {references.length>0&&<><small>{references.map(r=>r.name).join('、')}</small><button disabled={busy} onClick={()=>{setReferences([]);if(fileInput.current)fileInput.current.value=""}}>清除参考图</button></>}
    </>}
    {models.length>0&&!submit&&<button className="ks-action" disabled={!loaded||busy||!prompt.trim()||!model} onClick={()=>void run('generate')}><Lightning/>{busy?'处理中…':page===1&&references.length?'编辑图片':'生成'+titles[page]}</button>}
    {submit&&<div><small>任务 {submit.id} · {submit.status}</small>
      <button className="ks-action" disabled={busy||!key||!models.length} onClick={()=>void run('check')}>{tracking?'立即查询':'恢复查询'}</button>
      {tracking?<button disabled={busy} onClick={()=>{setTracking(false);say('已暂停自动查询，服务器端任务不会被取消。')}}>暂停自动查询</button>:<button disabled={busy} onClick={()=>{if(window.confirm('忘记此任务不会取消服务端生成及可能产生的费用。确定继续吗？')){setTask(null);say('已停止追踪，未取消服务端任务。')}}}>忘记本地任务</button>}
    </div>}
    <small>生成将使用账户额度，并按所选模型计费。</small>
  </div>
  return <div className={'pa-root ks'+(dark?' ks-dark':'')}>
    <style>{css}</style>
    <header><strong><i>K</i> Kejicode Studio</strong><nav>{nav.slice(0,5)}</nav>
      {legacy&&<button disabled={busy} onClick={legacy}>原版工作台</button>}
      <button disabled={busy} onClick={connect}><Key/>{models.length?'已连接':'连接'}</button>
    </header>
    {storageWarning&&<div role="status">{storageWarning}</div>}
    {notice&&<div role="status">{notice}</div>}
    <main>
    {gallery?<PromptGallery onApply={text=>{write(old=>({...old,1:text}));go(1);showGallery(false)}} onClose={()=>showGallery(false)} hostCatalog={!!legacy}/>:<>
    {page===0&&<div className="ks-home">
      <section className="ks-hero"><Artwork index={featured[hero]}/><div><small>STUDIO SELECT　/　0{hero+1}</small>
      <h1>{['追光，去雪峰之巅','驶向蔚蓝海岸','打造云朵舞台'][hero]}</h1>
      <button onClick={()=>apply(featured[hero])}>使用提示词 <ArrowRight/></button></div>
      <aside>{featured.map((i,j)=><button aria-label={presets[i][0]} key={i} className={hero===j?'sel':''} onClick={()=>slide(j)}/>)}</aside></section>
      <div className="ks-tools">{nav.slice(1,5)}</div>
      <button className="ks-action" onClick={()=>showGallery(true)}>打开完整提示词库</button>
      <h2>精选模板</h2>{templates()}
    </div>}
    {dark&&<div className="ks-work"><div className="ks-stage"><h3>{show?'生成结果':'灵感参考 · '+presets[preset][0]}</h3>
      <div className="ks-view">{show?page===1?<img src={show.source} alt="生成作品" />:<video controls src={show.source}/>:<Artwork index={preset}/>}</div>
      {exportButton}{templates(true)}</div>{form}</div>}
    {page===3&&<div className="ks-paper">{form}{show&&<article>{show.source}{exportButton}</article>}</div>}
    {page===4&&<div className="ks-paper"><h2>本地作品库</h2><p>作品和视频任务存储在本设备；API Key 不保存。远程作品链接可能过期，请及时导出。</p>{!loaded&&<p>正在读取本地作品…</p>}{loaded&&!works.length&&<p>暂无作品，先从首页选一个模板吧。</p>}{task&&<button onClick={()=>open(2)}>未完成的视频任务 · {task.status} <ArrowRight/></button>}{works.map(w=><div className="ks-work-row" key={w.id}><button onClick={()=>{go(w.kind);view(w);write(old=>({...old,[w.kind]:w.prompt}))}}>{titles[w.kind]} · {w.prompt.slice(0,30)} <ArrowRight/></button><button onClick={()=>{if(window.confirm("仅删除此设备中的作品记录？")){save(old=>old.filter(x=>x.id!==w.id));if(current?.id===w.id)view(undefined)}}}>删除</button></div>)}</div>}
    {page===5&&<div className="ks-paper"><button disabled={busy} onClick={()=>open(back)}><ArrowLeft/>返回</button><h2>连接 Kejicode</h2><p>{endpoint||'构建未设置网关地址'}</p>
      <label>API Key<input type="password" disabled={busy} autoComplete="off" value={key} onChange={e=>{setKey(e.target.value.trim());setModels([]);choose({});setTracking(false);say('')}}/></label>
      {key&&<button disabled={busy} onClick={()=>{setKey('');choose({});setTracking(false);setModels([]);say('已清除会话密钥')}}>清除密钥</button>}
      <p>密钥只在当前会话使用。连接时获取模型列表，不会调用生成接口。</p>
      <button className="ks-action" disabled={!key||busy||!endpoint||!loaded} onClick={()=>models.length?open(back):void run('models')}>{busy?'处理中…':models.length?'进入创作':'验证连接'}</button></div>}
    </>}
    </main>
    <footer>{nav.slice(0,5)}</footer>
  </div>
}

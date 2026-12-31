import {useState} from 'react'
import {House,Image,VideoCamera,NotePencil,Gear,ArrowRight,ArrowLeft,Lightning,Folder,Key} from '@phosphor-icons/react'
import {endpoint, type Transport, type Result} from './gateway'
import sheet from './templates.png?inline'
import css from './studio.css?raw'

const presets=[
  ['雪线之上','橙色冲锋衣的旅行者站在山巅，远处雪山被日出染成粉色，云雾流动，电影感广角。'],
  ['风的轮廓','红色运动墨镜与橙色外套，发丝迎风飞舞，晴空下的侧面肖像。'],
  ['春日香氛','粉色玻璃香水瓶，浅粉色砂岩展台，花瓣与午后阳光，商业静物摄影。'],
  ['海岸公路','海岸公路上一辆奶油色复古跑车驶向落日，镜头贴地跟拍，海面波光粼粼。'],
  ['云朵电台','白色毛绒精灵戴着黄色耳机，坐在紫色云朵里，柔软的三维玩具质感。'],
  ['雨后庭院','墨绿色森林中的木屋，雨后薄雾缓慢掠过湖面，水中倒影轻轻晃动。']
]
const titles=['首页','图片','视频','写作','作品','连接']
const icons=[House,Image,VideoCamera,NotePencil,Folder,Gear]
const featured=[0,3,4]
type Work={kind:number;prompt:string;source:string}
function Artwork({index}:{index:number}) {
  return <span className="ks-art"><img alt={presets[index][0]} src={sheet} style={{transform:'translate('+ (index%2?-75:-25)+'%,'+(-(Math.floor(index/2)+0.5)*100/3)+'%)'}}/></span>
}
function safeMedia(value:string,kind:number){
  if(/^https:\/\//i.test(value)) return value
  if(kind===1 && /^data:image\/(png|jpeg|webp);base64,/.test(value)) return value
  if(kind===2 && value.startsWith('data:video/mp4;base64,')) return value
  throw Error('返回了不支持的媒体地址')
}
export function Studio({send,legacy}:{send:Transport;legacy?:()=>void}){
  const [page,go]=useState(0),[hero,slide]=useState(0),[preset,setPreset]=useState(0)
  const [key,setKey]=useState(''),[models,setModels]=useState<string[]>([])
  const [chosen,choose]=useState<Record<number,string>>({}),[size,setSize]=useState('1536x1024')
  const [prompts,write]=useState<Record<number,string>>({})
  const [works,save]=useState<Work[]>([]),[current,view]=useState<Work>()
  const [notice,say]=useState(''),[busy,wait]=useState(false),[task,setTask]=useState('')
  const [back,returnTo]=useState(0)
  const prompt=prompts[page]||'',model=chosen[page]||'',dark=page===1||page===2
  const connect=()=>{if(page!==5)returnTo(page);go(5);say('')}
  function open(n:number){
    if(n===5)return connect()
    say('');go(n);view(undefined)
  }
  function apply(i:number,n=[3,5].includes(i)?2:1){
    setPreset(i);write({...prompts,[n]:presets[i][1]});open(n)
  }
  async function run(op:'models'|'generate'|'check'){
    if(busy)return
    if(!key.trim()){connect();say('请先输入 API Key');return}
    wait(true);say('')
    try{
      const ask:Transport=async q=>{
        const result=await send(q)
        if(result.error)throw Error('服务返回错误，请核对分组、模型权限及额度')
        return result
      }
      if(op==='models'){
        const res=await ask({op,key})
        const ids=Array.from(new Set((res.data||[]).flatMap(x=>x.id?[x.id]:[])))
        if(!ids.length)throw Error('没有可用模型，请检查密钥分组')
        setModels(ids);say('已连接 · '+ids.length+' 个可用模型');return
      }
      let source=''
      if(page===3){
        const res=await ask({op:'chat',key,body:{model,messages:[{role:'user',content:prompt}],stream:false}})
        source=res.choices?.[0]?.message?.content||''
      }else if(page===1){
        const res=await ask({op:'image',key,body:{model,prompt,size,n:1,response_format:'b64_json'}})
        const img=res.data?.[0]
        source=img?.b64_json?'data:image/png;base64,'+img.b64_json:img?.url||''
      }else{
        let res:Result=op==='check'?await ask({op:'status',key,id:task})
          :await ask({op:'video',key,body:{model,prompt}})
        const id=res.id||task
        if(['failed','cancelled','canceled'].includes(res.status||'')){setTask('');throw Error('视频任务失败或已取消')}
        source=res.video_url||res.url||res.data?.[0]?.url||''
        if(!source&&id){
          setTask(id)
          if(!['completed','succeeded','success'].includes(res.status||'')){
            say('任务状态 · '+(res.status||'已提交')+'，稍后刷新进度');return
          }
          source=(await ask({op:'content',key,id})).url||''
        }
        if(source)setTask('')
      }
      if(!source)throw Error('服务未返回可识别的作品')
      const work={kind:page,prompt,source:dark?safeMedia(source,page):source}
      save([work,...works]);view(work);say('生成完成 · 已加入本次会话作品')
    }catch(e){say(e instanceof Error?e.message:'连接失败')}
    finally{wait(false)}
  }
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
      a.download='Studio-'+Date.now()+['','.png','.mp4','.txt'][w.kind]
      a.click()
    }
    if(w.kind!==3)return download(w.source)
    reader.onload=()=>download(String(reader.result))
    reader.onerror=()=>say('无法导出文字')
    reader.readAsDataURL(file)
  }
  const exportButton=show&&(show.source.startsWith('https:')&&dark?
    <input aria-label="复制作品链接" value={show.source} readOnly onFocus={e=>e.target.select()}/>:
    <button onClick={()=>exportWork(show)}>保存到本机</button>)
  const form=<div className="ks-form">
    <h3>{titles[page]}创作</h3>
    <label>创意描述<textarea value={prompt} disabled={busy||!!submit} onChange={e=>write({...prompts,[page]:e.target.value})} placeholder="描述你想创作的内容…" /></label>
    {models.length?<label>模型<select value={model} disabled={busy||!!submit} onChange={e=>choose({...chosen,[page]:e.target.value})}><option value="">选择分组中的模型</option>{models.map(m=><option key={m}>{m}</option>)}</select></label>:<button className="ks-action" onClick={connect}><Key/>连接 Kejicode</button>}
    {page===1&&<label>画幅<select value={size} onChange={e=>setSize(e.target.value)}>{['1536x1024','1024x1024','1024x1536'].map(x=><option key={x}>{x}</option>)}</select></label>}
    {models.length>0&&<button className="ks-action" disabled={busy||(!submit&&(!prompt.trim()||!model))} onClick={()=>run(submit?'check':'generate')}><Lightning/>{busy?'请求中…':submit?'刷新视频进度':'生成'+titles[page]}</button>}
    {submit&&<small>任务 {task} <button disabled={busy} onClick={()=>{setTask('');say('已停止跟踪，服务端任务仍可能计费')}}>停止跟踪</button></small>}
    <small>生成将使用账户额度，按所选模型计费。</small>
  </div>
  return <div className={'pa-root ks'+(dark?' ks-dark':'')}>
    <style>{css}</style>
    <header><strong><i>K</i> Kejicode Studio</strong><nav>{nav.slice(0,5)}</nav>
      {legacy&&<button disabled={busy} onClick={legacy}>原版工坊</button>}
      <button disabled={busy} onClick={connect}><Key/>{models.length?'已连接':'连接'}</button>
    </header>
    {notice&&<div role="status">{notice}</div>}
    <main>
    {page===0&&<div className="ks-home">
      <section className="ks-hero"><Artwork index={featured[hero]}/><div><small>STUDIO SELECT　 /　 0{hero+1}</small>
      <h1>{['追光，去往雪线之上','驶向日落海岸','收听云朵电台'][hero]}</h1>
      <button onClick={()=>apply(featured[hero])}>使用提示词 <ArrowRight/></button></div>
      <aside>{featured.map((i,j)=><button aria-label={presets[i][0]} key={i} className={hero===j?'sel':''} onClick={()=>slide(j)}/>)}</aside></section>
      <div className="ks-tools">{nav.slice(1,5)}</div>
      <h2>灵感模板</h2>{templates()}
    </div>}
    {dark&&<div className="ks-work"><div className="ks-stage"><h3>{show?'本次生成':'灵感参考 · '+presets[preset][0]}</h3>
      <div className="ks-view">{show?page===1?<img src={show.source} alt="生成作品" />:<video controls src={show.source}/>:<Artwork index={preset}/>}</div>
      {exportButton}{templates(true)}</div>{form}</div>}
    {page===3&&<div className="ks-paper">{form}{show&&<article>{show.source}{exportButton}</article>}</div>}
    {page===4&&<div className="ks-paper"><h2>本次会话作品</h2><p>关闭工作台后会清空。远程作品请复制链接到浏览器保存。</p>{!works.length&&<p>暂无作品，先从首页选择一个模板吧。</p>}{works.map((w,i)=><button key={i} onClick={()=>{go(w.kind);view(w);write({...prompts,[w.kind]:w.prompt})}}>{titles[w.kind]} · {w.prompt.slice(0,30)} <ArrowRight/></button>)}</div>}
    {page===5&&<div className="ks-paper"><button disabled={busy} onClick={()=>open(back)}><ArrowLeft/>返回</button><h2>连接 Kejicode</h2><p>{endpoint||'构建未配置网关地址'}</p>
      <label>API Key<input type="password" disabled={busy} autoComplete="off" value={key} onChange={e=>{setKey(e.target.value.trim());setModels([]);choose({});setTask('');say('')}}/></label>
      {key&&<button disabled={busy} onClick={()=>{setKey('');choose({});setTask('');setModels([]);say('已清除会话密钥')}}>清除密钥</button>}
      <p>密钥仅用于当前会话。连接时读取模型列表，不发起生成。</p>
      <button className="ks-action" disabled={!key||busy||!endpoint} onClick={()=>models.length?open(back):run('models')}>{busy?'连接中…':models.length?'继续创作':'验证连接'}</button></div>}
    </main>
    <footer>{nav.slice(0,5)}</footer>
  </div>
}

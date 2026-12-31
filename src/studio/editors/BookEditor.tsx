import {useState,useRef,useEffect,useLayoutEffect} from 'react'
import {readBook,move,blankPage,panel,scenePrompt,exportBook,type Book,type Panel,type Character} from './book'
import {graphicFilename} from './graphicDocument'
import {readGraphicImage} from './GraphicEditor'
import {downloadEditorFile} from './downloadEditorFile'
import {maxProjectDocumentBytes} from '../workflows'
import {bookEditorTargets,type EditorTarget} from '../editorTargets'
import css from './book.css?raw'

type Props={comic:boolean;document?:Record<string,unknown>;onSave:(doc:Record<string,unknown>)=>void;onIllustrate:(text:string)=>void;onBatch?:(targets:EditorTarget[])=>void;onPickMaterial?:(target:EditorTarget)=>void}
export default function BookEditor({comic,document,onSave,onIllustrate,onBatch,onPickMaterial}:Props){
 const [book,set]=useState(()=>readBook(document,comic))
 const [page,jump]=useState(0),[cell,focus]=useState(0),[busy,wait]=useState(false),[error,warn]=useState('')
 const alive=useRef(true),latest=useRef(book)
 useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[])
 const active=book.pages[page]||book.pages[0]!,frame=active.panels[cell]||active.panels[0]!,cast=book.characters
 useLayoutEffect(()=>{
   if(!document)return
   const next=readBook(document,comic),before=latest.current
   if(JSON.stringify(next)===JSON.stringify(before))return
   const oldPage=before.pages[page],index=next.pages.findIndex(p=>p.id===oldPage?.id)
   const nextPage=index>=0?index:Math.min(page,next.pages.length-1)
   const oldPanel=oldPage?.panels[cell],nextPanel=next.pages[nextPage]!.panels.findIndex(p=>p.id===oldPanel?.id)
   latest.current=next;set(next);jump(nextPage);focus(nextPanel>=0?nextPanel:0)
 },[document,comic])
 const batchCount=book.pages.reduce((n,p)=>n+p.panels.filter(f=>f.scene.trim()&&!f.image).length,0)
 const currentTarget=()=>bookEditorTargets(latest.current,true).find(t=>t.slotId===frame.id)
 function emit(targets:EditorTarget[]){onSave(latest.current);onBatch?.(targets)}
 function save(patch:Partial<Book>){
   const next={...latest.current,...patch}
   if(JSON.stringify(next).length>maxProjectDocumentBytes){warn('项目过大，请减少插画或另建一册');return false}
   latest.current=next;set(next);onSave(next);warn('');return true
 }
 function select(n:number){jump(n);focus(0)}
 function update(patch:Partial<typeof active>){return save({pages:book.pages.map((v,i)=>i===page?{...v,...patch}:v)})}
 function edit(patch:Partial<Panel>){update({panels:active.panels.map((v,i)=>i===cell?{...v,...patch}:v)})}
 function person(id:string,patch:Partial<Character>){save({characters:cast.map(c=>c.id===id?{...c,...patch}:c)})}
 function remove(id:string){
   if(!confirm('删除此角色并解除所有分格中的关联？对白和图片会保留。'))return
   save({characters:cast.filter(c=>c.id!==id),pages:book.pages.map(p=>({...p,panels:p.panels.map(f=>f.character===id?{...f,character:''}:f)}))})
 }
 async function upload(file?:File,id?:string){
   if(!file)return
   wait(true)
   const frameId=frame.id
   try{const image=await readGraphicImage(file);if(alive.current){
     const current=latest.current
     if(id)save({characters:current.characters.map(c=>c.id===id?{...c,portrait:image}:c)})
     else save({pages:current.pages.map(p=>({...p,panels:p.panels.map(f=>f.id===frameId?{...f,image}:f)}))})
   }}
   catch(e){warn(String(e))}finally{wait(false)}
 }
 async function download(html:boolean){
   try{
     const data=html?exportBook(book):JSON.stringify(book)
     await downloadEditorFile(new Blob([data],{type:html?'text/html':'application/json'}),graphicFilename(book.title||'画册',html?'html':'json'))
   }catch(e){warn(String(e))}
 }
 const field=(name:string,value:string,change:(s:string)=>void,maxLength=100)=><label>{name}<input value={value} maxLength={maxLength} onChange={e=>change(e.target.value)}/></label>
 const picture=(id?:string)=><label>{id?'角色立绘':'本格插画'}<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{void upload(e.target.files?.[0],id);e.target.value=''}}/></label>
 return <fieldset className="ks-book" disabled={busy}>
 <style>{css}</style>
 <div className="kb-line"><h3>{comic?'漫画分格':'绘本编排'}</h3><button onClick={()=>download(true)}>导出全书 HTML</button><button onClick={()=>download(false)}>导出 JSON</button>{onBatch&&<button disabled={!batchCount} onClick={()=>emit(bookEditorTargets(latest.current).filter(t=>!t.hasImage))}>批量生成待补插画 · {batchCount}</button>}</div>
 {error&&<p role="alert">{error}</p>}
 <div className="kb-layout">
 <div>
 {field('书名',book.title,title=>save({title}))}
 {field('作者',book.author,author=>save({author}),60)}
 <div className="kb-line"><b>角色库 · {cast.length}</b><button disabled={cast.length>=12} onClick={()=>save({characters:[...cast,{id:crypto.randomUUID(),name:'新角色',description:'',portrait:''}]})}>＋ 添加角色</button></div>
 {cast.map(c=><details key={c.id} open><summary>{c.name||'未命名角色'}</summary>
 {c.portrait&&<img src={c.portrait} alt={c.name}/>}
 {field('角色名',c.name,name=>person(c.id,{name}),40)}
 <label>外观和性格<textarea maxLength={600} value={c.description} onChange={e=>person(c.id,{description:e.target.value})}/></label>
 {picture(c.id)}<button onClick={()=>remove(c.id)}>删除角色</button></details>)}
 </div>
 <div>
 <div className="kb-line">{book.pages.map((p,i)=><button key={p.id} aria-pressed={page===i} onClick={()=>select(i)}>第 {i+1} 页</button>)}<button disabled={book.pages.length>=32} onClick={()=>{if(save({pages:[...book.pages,blankPage()]}))select(book.pages.length)}}>＋ 新增页</button></div>
 <div className="kb-paper"><h2>{book.title||'未命名作品'}</h2><small>{book.author}</small>
 <div className={'kb-grid kb-n'+active.panels.length}>{active.panels.map((p,i)=><button key={p.id} aria-label={'编辑第 '+(i+1)+' 格'} aria-pressed={cell===i} onClick={()=>focus(i)}>
 {p.image?<img src={p.image} alt={p.scene}/>:<span>{p.scene||'添加本地插画'}</span>}
 {p.speech&&<strong>{cast.find(c=>c.id===p.character)?.name}　{p.speech}</strong>}</button>)}</div>
 <p>{active.caption}</p><small>{page+1} / {book.pages.length}</small></div>
 <div className="kb-line">{[-1,1].map(d=><button key={d} disabled={!book.pages[page+d]} onClick={()=>{save({pages:move(book.pages,page,d)});jump(page+d)}}>{d<0?'前移一页':'后移一页'}</button>)}
 <button disabled={book.pages.length<2} onClick={()=>{if(confirm('删除这一整页？')){save({pages:book.pages.filter((_,i)=>page!==i)});select(Math.max(0,page-1))}}}>删除页</button></div>
 </div>
 <div>
 {comic&&<div className="kb-line"><b>第 {cell+1} 格</b><button disabled={active.panels.length>=4} onClick={()=>{if(update({panels:[...active.panels,panel()]}))focus(active.panels.length)}}>新增分格</button><button disabled={active.panels.length<2} onClick={()=>{if(confirm('删除选中分格？')){update({panels:active.panels.filter((_,i)=>cell!==i)});focus(0)}}}>删除格</button></div>}
 {picture()}{onPickMaterial&&<button onClick={()=>{const target=currentTarget();if(target){onSave(latest.current);onPickMaterial(target)}}}>从素材库选图</button>}{frame.image&&<button onClick={()=>edit({image:''})}>移除插画</button>}
 <label>出场角色<select value={frame.character} onChange={e=>edit({character:e.target.value})}><option value="">无</option>{cast.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
 <label>画面描述<textarea maxLength={1200} value={frame.scene} onChange={e=>edit({scene:e.target.value})}/></label>
 {field('对白',frame.speech,speech=>edit({speech}),300)}
 <label>本页正文<textarea maxLength={2000} value={active.caption} onChange={e=>update({caption:e.target.value})}/></label>
 <button className="ks-action" disabled={!frame.scene.trim()} onClick={()=>onIllustrate(scenePrompt(book,frame))}>带入图片创作 →</button>
 {onBatch&&<button disabled={!frame.scene.trim()} onClick={()=>{const target=currentTarget();if(target)emit([target])}}>添加当前分格到生成队列</button>}
 <small>仅传递画面和角色文字。插画和立绘保存在本机。</small>
 </div></div></fieldset>
}

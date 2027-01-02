import {useMemo,useState} from 'react'
import {applyCues,maxDirectorScript,scriptCues,storyboardSrt,type DirectorArticle} from './storyboardDirector'
import type {Storyboard} from './storyboard'
import {downloadEditorFile} from './downloadEditorFile'
import './storyboardDirector.css'

type Props={doc:Storyboard;current:()=>Storyboard;save:(next:Storyboard)=>boolean;select:(id:string)=>void;articles:DirectorArticle[]}
export default function StoryboardDirectorDesk({doc,current,save,select,articles}:Props){
 const script=doc.directorScript||''
 const {cues,error}=useMemo(()=>scriptCues(script),[script])
 const [excluded,setExcluded]=useState<Set<string>>(()=>new Set()),[seconds,setSeconds]=useState('5'),[message,setMessage]=useState(''),[article,setArticle]=useState('')
 const imported=new Set(doc.shots.map(s=>s.sourceSegment).filter(Boolean))
 const available=cues.filter(c=>!imported.has(c.key)),chosen=new Set(available.filter(c=>!excluded.has(c.key)).map(c=>c.key))
 const change=(value:string)=>{
  if(value.length>maxDirectorScript){setMessage('超过 16000 字，请按段分批导入；原稿未改变。');return}
  if(!save({...current(),directorScript:value})){setMessage('保存失败，原稿未改变。');return}
  setMessage('')
 }
 const fromArticle=()=>{
  const source=articles.find(a=>a.id===article)
  if(!source)return
  if(script&&source.content!==script&&!window.confirm('用选中文稿替换拆镜原稿？已导入的镜头不会改变。'))return
  change(source.content);setExcluded(new Set())
 }
 const add=()=>{
  const live=current(),next=scriptCues(live.directorScript||'')
  if(next.error){setMessage(next.error);return}
  const result=applyCues(live,next.cues,chosen,Number(seconds))
  if(result.added&&!save(result.doc)){setMessage('分镜未写入，请检查项目剩余容量。');return}
  if(result.first)select(result.first)
  setMessage(result.message)
 }
 const exportSrt=async()=>{
  const text=storyboardSrt(current().shots)
  if(!text){setMessage('没有对白可导出。');return}
  try{await downloadEditorFile(new Blob([text],{type:'text/plain;charset=utf-8'}),'分镜字幕.srt');setMessage('已发起 SRT 字幕导出。')}catch(e){setMessage(e instanceof Error?e.message:'字幕导出失败')}
 }
 return <details className="ks-director"><summary>导演台 · 从脚本拆镜</summary>
  <p>在本机按行拆镜，不调用 AI、不扣费。每行一个镜头；可写「画面：雨后街道｜对白：天晴了」。原稿和镜头随项目保存。</p>
  {articles.length>0&&<div className="ks-dir-source"><label>本机已有文稿<select aria-label="已有文稿" value={article} onChange={e=>setArticle(e.target.value)}><option value="">选择文章项目</option>{articles.map(a=><option key={a.id} value={a.id}>{a.title}</option>)}</select></label><button type="button" disabled={!article} onClick={fromArticle}>使用文稿（不改原文）</button></div>}
  <label>拆镜原稿<textarea rows={4} aria-label="拆镜原稿" placeholder="粘贴有权使用的脚本，每行一镜" value={script} onChange={e=>change(e.target.value)}/></label>
  <div className="ks-dir-toolbar"><label>每镜初始时长（秒）<input type="number" min="0.5" max="300" step="0.1" value={seconds} onChange={e=>setSeconds(e.target.value)}/></label><span>{chosen.size} 段已选 / {cues.length} 段</span>
   <button type="button" disabled={!available.length} onClick={()=>setExcluded(new Set())}>全选新镜</button><button type="button" disabled={!chosen.size} onClick={()=>setExcluded(new Set(available.map(c=>c.key)))}>取消勾选</button></div>
  {error&&<p role="alert">{error}</p>}
  {!!cues.length&&<ul aria-label="拆镜预览" className="ks-dir-cues">{cues.map((c,i)=><li key={c.key}><label><input type="checkbox" aria-label={'勾选第 '+(i+1)+' 段'} checked={chosen.has(c.key)} disabled={imported.has(c.key)} onChange={e=>{const off=!e.target.checked;setExcluded(prev=>{const next=new Set(prev);if(off)next.add(c.key);else next.delete(c.key);return next})}}/><b>{String(i+1).padStart(2,'0')}</b><span>{c.visual||'（无画面文字）'}{c.dialogue&&<small>对白：{c.dialogue}</small>}</span>{imported.has(c.key)&&<em>已导入</em>}</label></li>)}</ul>}
  <div className="ks-dir-toolbar"><button className="ks-sb-primary" type="button" disabled={!chosen.size||!!error} onClick={add}>添加所选镜头</button><button type="button" disabled={!doc.shots.some(s=>s.dialogue.trim())} onClick={exportSrt}>导出 SRT 字幕</button></div>
  <small>按当前镜头顺序和时长导出对白字幕，不生成音频；无对白的镜头保留时间间隔。</small>
  {message&&<p role="status">{message}</p>}
 </details>
}

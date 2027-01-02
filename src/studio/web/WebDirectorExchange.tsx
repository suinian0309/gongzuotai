import {useEffect,useRef,useState} from 'react'
import {downloadEditorFile} from '../editors/downloadEditorFile'
import {directorMissing,type DirectorForm,type DirectorPreview} from './directorModel'
import {maxPlanBytes,prepareDirectorExchange,reviewDirectorResponse,type DirectorRequest} from './directorExchange'

export default function WebDirectorExchange({form,onApply}:{form:DirectorForm;onApply:(p:DirectorPreview)=>void}){
 const [pack,setPack]=useState<DirectorRequest>(),[response,setResponse]=useState(''),[issue,setIssue]=useState(''),[inputKind,setInputKind]=useState('')
 const current=useRef(0)
 useEffect(()=>{current.current++;setPack(undefined);setResponse('');setIssue('');setInputKind('');return()=>{current.current++}},[form])
 const fail=(e:unknown)=>setIssue(e instanceof Error?e.message:'本次未完成。')
 function prepare(){
  try{const request=prepareDirectorExchange(form);current.current++;setPack(request);setResponse('');setInputKind('');setIssue('本机已准备交接。请先检查下方实际文本，选择是否交给你有权使用的模型。')}catch(e){fail(e)}
 }
 async function loadFile(file?:File){
  const seq=++current.current
  if(!file)return
  setResponse('');setInputKind('');setIssue('')
  try{if(file.size>maxPlanBytes)throw Error('分镜回复超过 112 KiB，不会读取。')
   const text=await file.text();if(seq!==current.current)return;setResponse(text);setInputKind('文件');setIssue('已读取本机文本文件；尚未改变工程。')
  }catch(e){if(seq===current.current)fail(e)}
 }
 function apply(){
  if(!pack)return
  try{const p=reviewDirectorResponse(form,pack,response)
   if(!window.confirm('将核对后的 '+p.shots.length+' 镜带入本页可编辑预览？当前未保存剧本/预览会替换，已有工程不变；不下单、不扣费。'))return
   current.current++;onApply(p)
  }catch(e){fail(e)}
 }
 return <details className="kd-dir-ai"><summary>AI 编导：交换结构化分镜</summary>
  <p>用你选择的模型准备初稿，在本站审稿和逐镜编辑。这个入口不连接模型、不读取密钥、不创建媒体订单。只把你核对过的简报手动交给获授权的模型；模型与费用由你另行选择。</p>
  <button type="button" disabled={directorMissing(form,false).length>0} onClick={prepare}>{pack?'重新生成交接编号':'准备本轮编导简报'}</button>
  {pack&&<><label>将交给模型的文本（不含素材与授权说明、文件、活动账号、模型密钥或价格）<textarea aria-label="编导模型输入预览" readOnly rows={6} value={JSON.stringify(pack,null,2)}/></label>
   <button type="button" onClick={async()=>{try{await downloadEditorFile(new Blob([JSON.stringify(pack,null,2)],{type:'application/json;charset=utf-8'}),'director-request-'+pack.requestId+'.json');setIssue('已请求导出本轮 JSON；不会自动发送给任何服务。')}catch(e){fail(e)}}}>导出本轮简报 JSON</button>
   <label>载入已取得的结构化回复 <input type="file" accept=".json,application/json" aria-label="选择分镜回复文件" onChange={e=>{const f=e.currentTarget.files?.[0];e.currentTarget.value='';void loadFile(f)}}/></label>
   <label>或粘贴包含同一 requestId 的分镜 JSON<textarea aria-label="待审分镜回复" rows={5} value={response} onChange={e=>{current.current++;setInputKind('粘贴');setResponse(e.target.value);setIssue('')}}/></label>
   <button type="button" disabled={!response.trim()} onClick={apply}>核对并导入分镜预览</button><small>{inputKind?inputKind+'输入。':''}不会执行回复中的命令；编号只用于核对当前简报，不代表认证、价格或订单。</small></>}
  {issue&&<p role="status">{issue}</p>}
 </details>
}

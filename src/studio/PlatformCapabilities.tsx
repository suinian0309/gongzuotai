import {useEffect,useRef,useState} from 'react'
import type {DshAccountTransport} from './AccountPanel'
import {canTestFileExport,getCapabilityRows,getRuntimeKind,readRuntimeEvidence,runtimeLabel,type HostAuth,type WorkspaceEvidence} from './platformEvidence'
import {downloadEditorFile} from './editors/downloadEditorFile'

export function PlatformCapabilities({workspace,accountHost,endpointConfigured,disabled}:{workspace:WorkspaceEvidence;accountHost?:DshAccountTransport;endpointConfigured:boolean;disabled?:boolean}){
 const [refresh,setRefresh]=useState(0),[auth,setAuth]=useState<HostAuth>('unchecked'),[action,setAction]=useState<'host'|'export'|null>(null),[note,setNote]=useState('')
 const live=useRef(0)
 useEffect(()=>{live.current++;setAuth('unchecked');setAction(null);setNote('');return()=>{live.current++}},[accountHost,refresh])
 const evidence=readRuntimeEvidence(window,!!accountHost,endpointConfigured),kind=getRuntimeKind(evidence)
 const busy=!!action||!!disabled,button={minHeight:44,maxWidth:'100%',margin:'4px 6px 4px 0'}
 async function probe(){
   if(busy||kind!=='dsh'||!accountHost)return
   const id=++live.current;setAction('host');setNote('')
   try{
      const value=await accountHost.capability()
      if(id===live.current)setAuth(value?.available===true?'available':'unavailable')
   }catch{if(id===live.current)setAuth('failed')}
   finally{if(id===live.current)setAction(null)}
 }
 async function exportTest(){
   if(busy||!canTestFileExport(evidence,workspace))return
   const id=++live.current;setAction('export');setNote('')
   try{
     // Only an anonymous, synthetic, fixed text fixture. Never collect profile
     // data, projects, actual creative material, connection keys or tokens.
     await downloadEditorFile(new Blob(['Kejicode Studio: local file export test.\r\nNo account or project data.\r\n'],{type:'text/plain;charset=utf-8'}),'Studio-capability-test.txt')
     if(id===live.current)setNote(kind==='desktop'&&evidence.native.exporter?'桌面文件保存对话框已确认完成，请到所选位置核对测试文件。':'已发起测试文件保存或下载；请在文件管理器核对是否实际写入。')
   }catch{if(id===live.current)setNote('测试文件未确认导出（取消、系统拒绝或保存失败）。请检查文件选择器、浏览器或宿主。')}
   finally{if(id===live.current)setAction(null)}
 }
 return <section className="ks-settings-panel" aria-label="当前端能力">
  <small>DEVICE &amp; PLATFORM</small><h3>当前端实际能力</h3>
  <p><strong>{runtimeLabel[kind]}</strong> · 仅根据本机桥接和工作区状态检测；不是系统版本、签名或商业发布认证。</p>
  <div><button style={button} type="button" disabled={busy} onClick={()=>setRefresh(n=>n+1)}>重新检测本机能力</button>
  {kind==='dsh'&&accountHost&&<button type="button" style={button} disabled={busy} onClick={()=>void probe()}>{action==='host'?'检查中…':'检查 Host 授权能力'}</button>}
  <button type="button" style={button} disabled={busy||!canTestFileExport(evidence,workspace)} onClick={()=>void exportTest()}>{action==='export'?'等待文件选择…':'导出一份测试 TXT'}</button></div>
  {note&&<p role="status">{note}</p>}
  <dl style={{display:'grid',gap:8,marginBlock:8,overflowWrap:'anywhere'}}>{getCapabilityRows(evidence,workspace,auth).map(row=><div key={row.title} style={{paddingBlock:8,borderBottom:'1px solid #e0e4eb',minWidth:0}}><dt style={{display:'flex',flexWrap:'wrap',alignItems:'baseline',justifyContent:'space-between',gap:8}}><strong>{row.title}</strong><span className="ks-tag">{row.status}</span></dt><dd style={{marginLeft:0,marginTop:6,lineHeight:1.5}}>{row.detail}</dd></div>)}</dl>
  <small>设备间项目交接当前请使用本页提供的工程导入/导出入口。先另存重要内容；导入是手工恢复/搬迁，不是自动同步。测试 TXT 不包含账户或作品，也不会上传。</small>
 </section>
}

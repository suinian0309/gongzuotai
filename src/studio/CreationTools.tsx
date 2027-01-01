import {useMemo} from 'react'
import {inspectContent} from '../client/app/contentInspection'
import {downloadEditorFile} from './editors/downloadEditorFile'
import {defaultVideo,ratios,resolutions,type VideoOptions} from './creation'

export function VideoControls({value,change,disabled}:{value:VideoOptions;change:(v:VideoOptions)=>void;disabled:boolean}){
  return <fieldset className="ks-video-settings" disabled={disabled}>
    <legend>视频规格</legend>
    <label>时长（秒）<input type="number" min={2} max={30} step={1} placeholder="模型默认" value={value.seconds}
      onChange={e=>change({...value,seconds:e.target.value})}/></label>
    <label>画幅<select value={value.ratio} onChange={e=>change({...value,ratio:e.target.value})}>
      <option value="">模型默认</option>{ratios.map(x=><option value={x} key={x}>{x==='adaptive'?'自适应':x}</option>)}</select></label>
    <label>分辨率<select value={value.resolution} onChange={e=>change({...value,resolution:e.target.value})}>
      <option value="">模型默认</option>{resolutions.map(x=><option key={x}>{x}</option>)}</select></label>
    <label>音频<select value={value.audio} onChange={e=>change({...value,audio:e.target.value})}>
      <option value="">模型默认</option><option value="on">开启</option><option value="off">关闭</option></select></label>
    <small>支持 2–30 秒。时长、分辨率及音频可能影响费用。</small>
    <button onClick={()=>change(defaultVideo)}>恢复默认</button>
  </fieldset>
}

export function WritingDesk({text,edit,save,disabled,notify,dirty}:{
  text:string;edit:(s:string)=>void;save:()=>void;disabled:boolean;notify:(s:string)=>void;dirty:boolean
}){
  const report=useMemo(()=>inspectContent(text),[text])
  async function download(md:boolean){
    try{
      await downloadEditorFile(new Blob([text],{type:md?'text/markdown':'text/plain'}),'Studio-'+Date.now()+(md?'.md':'.txt'))
    }catch(e){notify(e instanceof Error?e.message:'导出失败')}
  }
  const empty=!text.trim()
  return <div className="ks-desk">
    <div className="ks-stage-head"><div><small>WRITING STUDIO</small><h2>内容编辑器</h2></div>
      <button className="ks-action" disabled={empty||disabled||!dirty} onClick={save}>另存为新作品</button></div>
    <textarea aria-label="正文" disabled={disabled} placeholder="直接撰写或粘贴正文，也可以用创作参数生成初稿。" value={text} onChange={e=>edit(e.target.value)}/>
    <div className="ks-desk-tools">
      <span>{report.charCount} 字 · {report.paragraphCount} 段{!empty&&' · 约 '+report.readingMinutes+' 分钟'}</span>
      <button disabled={empty} onClick={()=>void download(true)}>导出 Markdown</button>
      <button disabled={empty} onClick={()=>void download(false)}>导出 TXT</button>
    </div>
    {dirty&&<small>编辑内容尚未保存，关闭前请另存或导出。</small>}
    {!empty&&<details className="ks-inspect"><summary>本地质检 · 参考分 {report.score}/100</summary>
      <p>平均每段 {report.avgParagraphChars} 字 · {report.hasHeading?'已识别一级标题':'未识别一级标题'}</p>
      {report.clicheHits.length>0&&<p>可斟酌的表达：{report.clicheHits.join('、')}</p>}
      {report.suggestions.map(s=><p key={s}>{s}</p>)}
    </details>}
  </div>
}

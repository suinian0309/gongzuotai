import {useEffect,useId,useRef,useState} from 'react'
import {applyMarkdownAction,type MarkdownAction} from '../../client/app/markdown'
import {articleThemes,createArticleVersion,exportArticleHtml,exportArticleMarkdown,normalizeArticleDraft,renderArticleFragment,restoreArticleVersion,type ArticleDraft,type ArticleText,type ArticleTheme} from './articleDraft'
import './articleEditor.css'
import {downloadEditorFile} from './downloadEditorFile'
import {articleTargets,type EditorTarget} from '../editorTargets'
type Props={onBatch:(targets:EditorTarget[])=>void;onPickMaterial:(target:EditorTarget)=>void;projectId:string;document:Record<string,unknown>|undefined;onSave:(document:Record<string,unknown>)=>void}
const tools:{action:MarkdownAction;label:string;mark:string}[]=[{action:'heading',label:'小标题',mark:'H2'},{action:'bold',label:'加粗',mark:'B'},{action:'italic',label:'斜体',mark:'I'},{action:'quote',label:'引用',mark:'“'},{action:'bullet',label:'项目符号',mark:'•'},{action:'ordered',label:'编号列表',mark:'1.'},{action:'hr',label:'分割线',mark:'—'},{action:'code',label:'代码格式',mark:'</>'}]
async function articleDownload(name:string,content:string,mime:string){await downloadEditorFile(new Blob([content],{type:mime}),name)}
function fileName(title:string,extension:string){
  return ((title.trim().replace(/[\x00-\x1f\\/:*?"<>|]/g,'_').replace(/[. ]+$/g,'').slice(0,80)||'公众号草稿')+'.'+extension)
}
function timeLabel(value:string){if(!value)return '尚未编辑';const date=new Date(value);return Number.isNaN(date.getTime())?'时间未知':date.toLocaleString('zh-CN')}
function snapshot(draft:ArticleDraft){return {...draft,kind:'kejicode.article',schemaVersion:1}}
export default function ArticleEditor({projectId,document,onSave,onBatch,onPickMaterial}:Props){
  const [draft,setDraft]=useState(()=>normalizeArticleDraft(document))
  const [mode,setMode]=useState<'split'|'edit'|'preview'>('split')
  const [width,setWidth]=useState<'phone'|'wide'>('phone')
  const [message,setMessage]=useState('')
  const textarea=useRef<HTMLTextAreaElement>(null),uid=useId()
  useEffect(()=>{setDraft(normalizeArticleDraft(document));setMode('split');setMessage('')},[projectId])
  const commit=(next:ArticleDraft,notice?:string)=>{
    setDraft(next);onSave(snapshot(next));if(notice)setMessage(notice)
  }
  const change=<K extends keyof ArticleText>(key:K,value:ArticleText[K])=>commit({...draft,[key]:value,updatedAt:new Date().toISOString()})
  function apply(action:MarkdownAction){
    const el=textarea.current;if(!el)return
    const next=applyMarkdownAction(draft.content,el.selectionStart,el.selectionEnd,action)
    change('content',next.value.slice(0,100000))
    requestAnimationFrame(()=>{el.focus();el.setSelectionRange(next.selectionStart,next.selectionEnd)})
  }
  const createVersion=()=>{const now=new Date().toISOString();commit(createArticleVersion(draft,crypto.randomUUID(),now),'已保存历史版本')}
  function restore(id:string){
    if(!window.confirm('恢复此版本将替换当前正文和排版。确定恢复？'))return
    const now=new Date().toISOString()
    const restored=restoreArticleVersion(draft,id,now)
    commit({...restored,versions:createArticleVersion(draft,crypto.randomUUID(),now).versions},'已恢复历史版本（当前内容亦已存为新版本）')
  }
  const exportFile=async(kind:'html'|'md'|'json')=>{
    const text=kind==='html'?exportArticleHtml(draft):kind==='md'?exportArticleMarkdown(draft):JSON.stringify(snapshot(draft),null,2)
    try{await articleDownload(fileName(draft.title,kind),text,kind==='html'?'text/html;charset=utf-8':kind==='md'?'text/markdown;charset=utf-8':'application/json;charset=utf-8');setMessage('已生成 '+kind.toUpperCase()+' 文件')}catch(error){setMessage('导出失败：'+(error instanceof Error?error.message:'请重试'))}
  }
  async function copyArticle(){
    try{
      if(typeof ClipboardItem!=='undefined'&&navigator.clipboard?.write){
        await navigator.clipboard.write([new ClipboardItem({'text/html':new Blob([renderArticleFragment(draft)],{type:'text/html'}),'text/plain':new Blob([exportArticleMarkdown(draft)],{type:'text/plain'})})]);setMessage('已复制排版内容，可粘贴到公众号编辑器')
      }else if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(exportArticleMarkdown(draft));setMessage('当前环境只能复制 Markdown 文本，可另行导出 HTML')}
      else setMessage('当前环境不支持剪贴板，请导出 HTML')
    }catch{setMessage('剪贴板访问受限，请导出 HTML 或 Markdown')}
  }
  async function importDraft(file:File|undefined){
    if(!file)return
    try{
      if(file.size>4*1024*1024)throw new Error('草稿不能超过 4MB')
      const parsed=JSON.parse(await file.text()) as Record<string,unknown>
      if(parsed.kind!=='kejicode.article'||parsed.schemaVersion!==1||typeof parsed.content!=='string')throw new Error('不是本编辑器导出的草稿 JSON')
      if(!window.confirm('导入草稿将替换当前文章和历史版本。确定导入？'))return
      commit({...normalizeArticleDraft(parsed),updatedAt:new Date().toISOString()},'已导入本地草稿')
    }catch(error){setMessage('导入失败：'+(error instanceof Error?error.message:'文件格式无效'))}
  }
  const [body,cover]=articleTargets(draft)
  const hasTopic=!!(draft.title.trim()||draft.content.trim())
  return <section className="ks-article-editor" aria-label="公众号排版编辑器">
    <div className="ka-header"><div><h3>公众号排版编辑器</h3><p>本地草稿 · 所见即所得 · 无需连接模型即可编辑和导出</p></div>
      <div className="ka-actions"><button type="button" onClick={createVersion}>保存版本</button><button type="button" onClick={()=>void copyArticle()}>复制排版</button><button type="button" className="ka-primary" onClick={()=>exportFile('html')}>导出 HTML</button></div>
    </div>
    <div className="ka-bar"><div className="ka-switch" aria-label="编辑模式">{(['split','edit','preview'] as const).map(m=><button type="button" key={m} aria-pressed={mode===m} className={mode===m?'active':''} onClick={()=>setMode(m)}>{m==='split'?'分栏预览':m==='edit'?'专注编辑':'仅预览'}</button>)}</div>
      <div className="ka-actions"><label className="ka-import" htmlFor={uid}>导入草稿<input id={uid} type="file" accept=".json,application/json" onChange={e=>{void importDraft(e.target.files?.[0]);e.currentTarget.value=''}}/></label><button type="button" onClick={()=>exportFile('md')}>导出 Markdown</button><button type="button" onClick={()=>exportFile('json')}>导出草稿 JSON</button></div>
    </div>
    <div className="ka-actions" style={{flexWrap:'wrap',marginBottom:12}}>
      <button disabled={!hasTopic||body.prompt.length>32768} onClick={()=>onBatch([body])}>正文加入队列</button>
      <button disabled={!hasTopic} onClick={()=>onBatch([cover])}>封面加入队列</button>
      <button onClick={()=>onPickMaterial(cover)}>从素材库选封面</button>
      {draft.cover&&<button onClick={()=>commit({...draft,cover:undefined,updatedAt:new Date().toISOString()})}>移除封面</button>}
      <small>{!hasTopic?'先填写标题或正文':body.prompt.length>32768?'正文过长，请缩短后再入队':'正文回填前自动存版 · 封面取前 1800 字作参考'}</small>
    </div>
    <div className={'ka-grid ka-'+mode}>
      {mode!=='preview'&&<div className="ka-input-panel">
        <h4>文章信息</h4><label>文章标题<input aria-label="文章标题" value={draft.title} maxLength={300} placeholder="输入文章标题" onChange={e=>change('title',e.target.value)}/></label>
        <div className="ka-row"><label>作者 / 来源<input aria-label="文章作者" value={draft.author} maxLength={120} placeholder="作者或栏目名称" onChange={e=>change('author',e.target.value)}/></label><label>眉题 / 栏目<input aria-label="文章眉题" value={draft.eyebrow} maxLength={120} placeholder="栏目标签" onChange={e=>change('eyebrow',e.target.value)}/></label></div>
        <div className="ka-toolbar" role="toolbar" aria-label="Markdown 格式工具">{tools.map(t=><button key={t.action} type="button" title={t.label} aria-label={t.label} onMouseDown={e=>e.preventDefault()} onClick={()=>apply(t.action)}>{t.mark}</button>)}</div>
        <label>文章正文<textarea ref={textarea} aria-label="文章正文" value={draft.content} maxLength={100000} rows={14} placeholder={'输入 Markdown 正文，支持标题、粗体、引用、列表等。\n\n## 文章小标题\n在这里开始创作…'} onChange={e=>change('content',e.target.value)}/></label>
        <p className="ka-counter">{draft.content.length.toLocaleString()} 字符 · 10 万字符上限</p>
        <label>文末说明<input aria-label="文末说明" value={draft.footer} maxLength={300} placeholder="联系方式、署名、品牌说明（可选）" onChange={e=>change('footer',e.target.value)}/></label>
      </div>}
      {mode!=='edit'&&<div className="ka-preview-panel"><div className="ka-preview-top"><h4>阅读预览</h4><div className="ka-switch"><button type="button" className={width==='phone'?'active':''} aria-pressed={width==='phone'} onClick={()=>setWidth('phone')}>手机</button><button type="button" className={width==='wide'?'active':''} aria-pressed={width==='wide'} onClick={()=>setWidth('wide')}>宽屏</button></div></div>
        <div className={'ka-paper ka-paper-'+width} data-testid="article-preview" dangerouslySetInnerHTML={{__html:renderArticleFragment(draft)}}/>
        {!draft.content&&<p className="ka-hint">输入正文后实时预览。外部图片不会自动加载，链接仅按文本展示。</p>}
      </div>}
      <div className="ka-inspector"><h4>排版方案</h4><div className="ka-themes">{(Object.keys(articleThemes) as ArticleTheme[]).map(theme=><button key={theme} type="button" aria-label={articleThemes[theme].label} aria-pressed={draft.theme===theme} className={draft.theme===theme?'active':''} onClick={()=>change('theme',theme)}><i style={{background:articleThemes[theme].accent}}/>{articleThemes[theme].label}</button>)}</div>
        <label>正文字号<select aria-label="正文字号" value={draft.fontSize} onChange={e=>change('fontSize',Number(e.target.value))}>{[14,15,16,17,18,20].map(n=><option key={n} value={n}>{n}px</option>)}</select></label>
        <label>行距<select aria-label="文章行距" value={draft.lineHeight} onChange={e=>change('lineHeight',Number(e.target.value))}>{[1.5,1.7,1.9,2.1].map(n=><option value={n} key={n}>{n} 倍</option>)}</select></label>
        <label>正文对齐<select aria-label="正文对齐" value={draft.align} onChange={e=>change('align',e.target.value==='justify'?'justify':'left')}><option value="left">左对齐</option><option value="justify">两端对齐</option></select></label>
        <div className="ka-version-list"><h4>历史版本 <span>{draft.versions.length}/12</span></h4>{draft.versions.length===0?<p>保存版本后可恢复文章内容和样式。</p>:draft.versions.map(v=><div className="ka-version" key={v.id}><div><strong>{v.text.title||'未命名文章'}</strong><small>{timeLabel(v.date)}</small></div><button type="button" aria-label={'恢复版本 '+(v.text.title||'未命名文章')} onClick={()=>restore(v.id)}>恢复</button></div>)}</div>
      </div>
    </div>
    <div className="ka-footer"><span>本地草稿 · 最后编辑 {timeLabel(draft.updatedAt)}</span><span role="status">{message||'不会自动发布或访问公众号账号'}</span></div>
  </section>
}

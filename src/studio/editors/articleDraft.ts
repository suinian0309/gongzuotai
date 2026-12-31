import {safeEditorRaster} from '../editorRaster'
// Original Markdown toolbar commands are reused under the repository MIT license.
export type ArticleTheme = 'clean' | 'paper' | 'ocean' | 'ink'
export interface ArticleText {
  title:string; author:string; eyebrow:string; content:string; footer:string
  theme:ArticleTheme; fontSize:number; lineHeight:number; align:'left'|'justify'
}
export interface ArticleVersion { id:string; date:string; text:ArticleText }
export interface ArticleDraft extends ArticleText { cover?:string; versions:ArticleVersion[]; updatedAt:string }
export const articleThemes = {
  clean:{label:'清新商务',accent:'#176b63',light:'#edf8f5',text:'#202b30',font:'Arial,Microsoft YaHei,sans-serif'},
  paper:{label:'古典书卷',accent:'#8c5a2b',light:'#f7efe4',text:'#3a2a1a',font:'SimSun,Songti SC,serif'},
  ocean:{label:'科技蓝',accent:'#235af9',light:'#eaf1ff',text:'#233044',font:'Arial,Microsoft YaHei,sans-serif'},
  ink:{label:'极简黑白',accent:'#252932',light:'#f3f4f6',text:'#22262d',font:'Arial,Microsoft YaHei,sans-serif'},
}
export const defaultArticle:ArticleText={title:'',author:'',eyebrow:'',content:'',footer:'',theme:'clean',fontSize:16,lineHeight:1.9,align:'left'}
const trim=(value:unknown,max:number)=>typeof value==='string'?value.slice(0,max):''
function isTheme(value:unknown):value is ArticleTheme{return typeof value==='string'&&Object.prototype.hasOwnProperty.call(articleThemes,value)}
export function normalizeArticleText(value:unknown):ArticleText{
  const v=value&&typeof value==='object'?value as Record<string,unknown>:{}
  return {title:trim(v.title,300),author:trim(v.author,120),eyebrow:trim(v.eyebrow,120),content:trim(v.content,100000),footer:trim(v.footer,300),theme:isTheme(v.theme)?v.theme:'clean',fontSize:[14,15,16,17,18,20].includes(Number(v.fontSize))?Number(v.fontSize):16,lineHeight:[1.5,1.7,1.9,2.1].includes(Number(v.lineHeight))?Number(v.lineHeight):1.9,align:v.align==='justify'?'justify':'left'}
}
export function normalizeArticleDraft(value:unknown):ArticleDraft{
  const v=value&&typeof value==='object'?value as Record<string,unknown>:{}
  const versions:Array<ArticleVersion>=Array.isArray(v.versions)?v.versions.filter(item=>item&&typeof item==='object'&&typeof item.id==='string'&&typeof item.date==='string'&&item.text&&typeof item.text==='object').slice(0,12).map(item=>({id:trim(item.id,100),date:trim(item.date,80),text:normalizeArticleText(item.text)})):[]
  return {...normalizeArticleText(v),...(safeEditorRaster(v.cover)?{cover:v.cover}:{}),updatedAt:trim(v.updatedAt,80),versions}
}
export function createArticleVersion(draft:ArticleDraft,id:string,date:string):ArticleDraft{
  return {...draft,updatedAt:date,versions:[{id,date,text:normalizeArticleText(draft)},...draft.versions].slice(0,12)}
}
export function restoreArticleVersion(draft:ArticleDraft,id:string,date:string):ArticleDraft{
  const version=draft.versions.find(v=>v.id===id)
  return version?{...draft,...version.text,updatedAt:date}:draft
}
export const escapeArticleHtml=(v:string)=>v.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;')
// Parse a small explicit Markdown subset, escaping text before emitting only known markup.
// Links are rendered as text in this offline editor; images never cause a resource request.
function inline(value:string,accent:string):string{
  const tokens=/(!?\[([^\]\n]+)\]\(([^)\n]*)\)|\*\*([^*\n]+)\*\*|__([^_\n]+)__|\*([^*\n]+)\*|_([^_\n]+)_|\x60([^\x60\n]+)\x60)/g
  let out='',offset=0
  for(const match of value.matchAll(tokens)){
    const at=match.index??0;out+=escapeArticleHtml(value.slice(offset,at));offset=at+match[0].length
    if(match[2]!==undefined){out+=escapeArticleHtml(match[0].startsWith('!')?'[图片：'+match[2]+']':match[2]+'（'+match[3]+'）')}
    else if(match[4]!==undefined||match[5]!==undefined)out+='<strong style="color:'+accent+';font-weight:700;">'+escapeArticleHtml(match[4]??match[5])+'</strong>'
    else if(match[6]!==undefined||match[7]!==undefined)out+='<em>'+escapeArticleHtml(match[6]??match[7])+'</em>'
    else out+='<code style="background:#eef0f4;padding:2px 4px;border-radius:3px;">'+escapeArticleHtml(match[8]??'')+'</code>'
  }
  return out+escapeArticleHtml(value.slice(offset))
}
export function renderArticleBody(value:string,theme:ArticleTheme,align:ArticleText['align']='left'):string{
  const p=articleThemes[theme],lines=value.replace(/\r\n/g,'\n').split('\n'),out:string[]=[]
  let list:''|'ol'|'ul'='',code:string[]|null=null
  const closeList=()=>{if(list){out.push('</'+list+'>');list=''}}
  for(const line of lines){
    if(/^\s*\x60{3}/.test(line)){
      closeList();if(code===null) code=[];else {out.push('<pre style="white-space:pre-wrap;background:'+p.light+';padding:12px;border-radius:6px;"><code>'+escapeArticleHtml(code.join('\n'))+'</code></pre>');code=null};continue
    }
    if(code!==null){code.push(line);continue}
    if(!line.trim()){closeList();continue}
    const bullet=line.match(/^\s*[-*+]\s+(.*)$/),ordered=line.match(/^\s*\d+[.)]\s+(.*)$/)
    if(bullet||ordered){const next=bullet?'ul':'ol';if(next!==list){closeList();list=next;out.push('<'+list+' style="padding-left:24px;margin:0 0 16px;">')}out.push('<li style="margin:6px 0;">'+inline((bullet??ordered)![1],p.accent)+'</li>');continue}
    closeList()
    const heading=line.match(/^(#{1,6})\s+(.*)$/),quote=line.match(/^\s*>\s?(.*)$/)
    if(heading){const tag='h'+Math.min(heading[1].length+1,6);out.push('<'+tag+' style="font-size:'+Math.max(16,24-heading[1].length*2)+'px;line-height:1.45;margin:28px 0 12px;color:'+p.accent+';font-weight:700;">'+inline(heading[2],p.accent)+'</'+tag+'>')}
    else if(quote)out.push('<blockquote style="border-left:3px solid '+p.accent+';background:'+p.light+';padding:10px 14px;margin:15px 0;color:'+p.accent+';">'+inline(quote[1],p.accent)+'</blockquote>')
    else if(/^\s*([-*_])\1{2,}\s*$/.test(line))out.push('<hr style="border:0;border-top:1px solid #dfe4e8;margin:24px 0;">')
    else out.push('<p style="margin:0 0 14px;text-align:'+align+';">'+inline(line,p.accent)+'</p>')
  }
  closeList()
  if(code!==null)out.push('<pre style="white-space:pre-wrap;background:'+p.light+';padding:12px;"><code>'+escapeArticleHtml(code.join('\n'))+'</code></pre>')
  return out.join('\n')
}
export function renderArticleFragment(value:ArticleText & {cover?:string}):string{
  const v=normalizeArticleText(value),p=articleThemes[v.theme]
  return '<section style="box-sizing:border-box;max-width:760px;margin:0 auto;padding:24px 16px;background:#fff;color:'+p.text+';word-break:break-word;overflow-wrap:anywhere;font-family:'+p.font+';font-size:'+v.fontSize+'px;line-height:'+v.lineHeight+';">'+
    (v.eyebrow?'<p style="color:'+p.accent+';font-size:13px;letter-spacing:2px;margin:0 0 10px;">'+escapeArticleHtml(v.eyebrow)+'</p>':'')+
    '<h1 style="font-size:27px;line-height:1.4;color:'+p.text+';margin:0 0 12px;font-weight:700;">'+escapeArticleHtml(v.title||'未命名文章')+'</h1>'+
    (v.author?'<p style="font-size:13px;color:#717780;margin:0 0 14px;">'+escapeArticleHtml(v.author)+'</p>':'')+
    '<div style="height:3px;width:48px;background:'+p.accent+';margin:16px 0 22px;"></div>'+
    (safeEditorRaster(value.cover)?'<img alt="文章封面" style="display:block;width:100%;margin-bottom:20px" src="'+value.cover+'">':'')+
    renderArticleBody(v.content,v.theme,v.align)+
    (v.footer?'<p style="color:'+p.accent+';font-size:13px;margin:30px 0 0;padding-top:12px;border-top:1px solid #e2e6e9;text-align:center;">'+escapeArticleHtml(v.footer)+'</p>':'')+'</section>'
}
export function exportArticleHtml(value:ArticleText & {cover?:string}):string{
  const v=normalizeArticleText(value)
  return '<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+escapeArticleHtml(v.title||'未命名文章')+'</title></head><body style="margin:0;background:#fff;">'+renderArticleFragment(value)+'</body></html>'
}
export function exportArticleMarkdown(value:ArticleText & {cover?:string}):string {
  const v=normalizeArticleText(value)
  return [v.eyebrow,v.title?'# '+v.title:'',v.author,safeEditorRaster(value.cover)?'![文章封面]('+value.cover+')':'',v.content,v.footer].filter(Boolean).join('\n\n')
}

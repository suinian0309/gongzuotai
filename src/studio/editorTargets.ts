import {allowedGraphicImage,normalizeGraphicDocument,type GraphicDocument,type GraphicPage} from './editors/graphicDocument'
import {readBook,scenePrompt,type Book,type Panel} from './editors/book'
import {updateProjectDocument,type StudioProject} from './workflows'

export type EditorTarget={slotId:string;slotKind:'book-panel'|'graphic-page';prompt:string;label:string;reference?:string;fingerprint:string;hasImage:boolean}
export type EditorResultTarget=Pick<EditorTarget,'slotId'|'slotKind'|'fingerprint'>

// Content fingerprints deliberately omit positions so moving a page or panel
// does not redirect a pending job. A changed description, cast, image or page
// layout invalidates auto-fill; generated art can still be retained as a Work.
function fingerprint(parts:unknown[]):string{
  const raw=JSON.stringify(parts)
  let a=0x811c9dc5,b=0x9e3779b9
  for(let i=0;i<raw.length;i++){
    const c=raw.charCodeAt(i)
    a=Math.imul(a^c,0x01000193)
    b=Math.imul(b^c,0x85ebca6b)
  }
  return raw.length.toString(36)+'-'+(a>>>0).toString(16)+'-'+(b>>>0).toString(16)
}
// Accept local raster data only. A URL is never fetched and SVG never enters
// project markup. Verify the actual magic bytes as well as the declaration.
export function safeEditorRaster(source:unknown):source is string {
  if(!allowedGraphicImage(source))return false
  const match=/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(source)
  if(!match||match[2]!.length%4!==0)return false
  try{
    const prefix=atob(match[2]!.slice(0,16))
    const bytes=Array.from(prefix,c=>c.charCodeAt(0))
    if(match[1]==='png')return bytes.length>=8&&[137,80,78,71,13,10,26,10].every((n,i)=>bytes[i]===n)
    if(match[1]==='jpeg')return bytes[0]===255&&bytes[1]===216&&bytes[2]===255
    return prefix.slice(0,4)==='RIFF'&&prefix.slice(8,12)==='WEBP'
  }catch{return false}
}

function panelFingerprint(book:Book,frame:Panel,caption:string){
  const character=book.characters.find(c=>c.id===frame.character)
  return fingerprint([book.comic,book.title,frame.scene,frame.speech,caption,frame.character,character?.name,character?.description,character?.portrait,frame.image])
}
export function bookEditorTargets(book:Book,includeEmpty=false):EditorTarget[]{
  return book.pages.flatMap((page,pi)=>page.panels.flatMap((frame,fi)=>{
    if(!includeEmpty&&!frame.scene.trim())return []
    const reference=book.characters.find(c=>c.id===frame.character)?.portrait
    return [{slotId:frame.id,slotKind:'book-panel' as const,prompt:scenePrompt(book,frame),label:'第 '+(pi+1)+' 页'+(book.comic?' · 第 '+(fi+1)+' 格':''),fingerprint:panelFingerprint(book,frame,page.caption),hasImage:!!frame.image,...(safeEditorRaster(reference)?{reference}:{})}]
  }))
}
function graphicFingerprint(doc:GraphicDocument,page:GraphicPage){
  return fingerprint([doc.title,doc.ratio,page.layout,page.title,page.subtitle,page.body,page.background,page.foreground,page.accent,page.imagePosition,page.image])
}
export function graphicEditorTargets(doc:GraphicDocument,includeEmpty=false):EditorTarget[]{
  return doc.pages.flatMap((page,index)=>{
    if(!includeEmpty&&![page.title,page.subtitle,page.body].some(x=>x.trim()))return []
    const prompt=['系列配图',doc.title,page.title,page.subtitle,page.body,'版式：'+page.layout+'；比例：'+doc.ratio+'；主色：'+page.background+' '+page.accent,'绘制与文字主题协调的单张插画，不把正文排版进图片。'].filter(Boolean).join(' · ')
    return [{slotId:page.id,slotKind:'graphic-page' as const,prompt,label:'第 '+(index+1)+' 页 · '+(page.title||'未命名'),fingerprint:graphicFingerprint(doc,page),hasImage:!!page.image}]
  })
}
export function listEditorTargets(project:StudioProject):EditorTarget[]{
  if(project.type==='comic'||project.type==='storybook')return bookEditorTargets(readBook(project.document,project.type==='comic'))
  if(project.type==='graphic')return graphicEditorTargets(normalizeGraphicDocument(project.document))
  return []
}
export function applyEditorResult(project:StudioProject,target:EditorResultTarget,source:unknown):StudioProject{
  if(!safeEditorRaster(source))return project
  if(target.slotKind==='book-panel'&&(project.type==='comic'||project.type==='storybook')){
    const doc=readBook(project.document,project.type==='comic')
    let matched=false
    const pages=doc.pages.map(page=>({...page,panels:page.panels.map(frame=>{
      if(frame.id!==target.slotId||panelFingerprint(doc,frame,page.caption)!==target.fingerprint)return frame
      matched=true;return {...frame,image:source}
    })}))
    return matched?updateProjectDocument(project,{...doc,pages}):project
  }
  if(target.slotKind==='graphic-page'&&project.type==='graphic'){
    const doc=normalizeGraphicDocument(project.document)
    let matched=false
    const pages=doc.pages.map(page=>{
      if(page.id!==target.slotId||graphicFingerprint(doc,page)!==target.fingerprint)return page
      matched=true;return {...page,image:source}
    })
    return matched?updateProjectDocument(project,{...doc,pages}):project
  }
  return project
}

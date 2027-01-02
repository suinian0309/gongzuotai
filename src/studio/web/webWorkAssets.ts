import {validWork,type Work,type Workspace,maxWorks} from '../workspace'
import {changeStageAssetReference} from '../ProjectAssetReferences'
import {historyWorkspaceFits} from '../projectHistory'
import {importMaterial} from '../materials'
import {fileType,type AssetHead} from './webAssetClient'
export type WorkTarget={projectId:string;stageId:string}
const cap=16*1024*1024
export function archiveKind(w:Work){if(!validWork(w)||!w.source)return
 if(w.kind===3)return w.source.length<=cap?'text/plain':undefined
 if(w.source.length>4*Math.ceil(cap/3)+40)return
 const m=/^data:(image\/(?:png|jpeg|webp)|video\/mp4);base64,/.exec(w.source)
 if(m&&(w.kind===1&&m[1].startsWith('image/')||w.kind===2&&m[1]==='video/mp4'))return m[1]
}
const ext:Record<string,string>={'text/plain':'txt','video/mp4':'mp4','image/png':'png','image/jpeg':'jpg','image/webp':'webp'}
export function workFileName(w:Work){const mime=archiveKind(w);return mime?'Studio-'+({1:'图片',2:'视频',3:'正文'}[w.kind])+'.'+ext[mime]:''}
export function workFile(w:Work,name:string){const type=archiveKind(w);if(!type||fileType(name)!==type)throw Error('文件名和本机作品类型不符，或作品仅为外链。')
 let data:BlobPart=w.source
 if(w.kind!==3){const b=w.source.slice(w.source.indexOf(',')+1);if(!b.length||b.length%4||!/^[A-Za-z0-9+/]+={0,2}$/.test(b)||btoa(atob(b.slice(-4)))!==b.slice(-4))throw Error('本机媒体编码无效。');data=Uint8Array.from(atob(b),c=>c.charCodeAt(0)).buffer}
 const f=new File([data],name,{type});if(!f.size||f.size>cap)throw Error('此作品超过可归档文件上限。');return f
}
export async function localWork(h:AssetHead,blob:Blob):Promise<Work>{
 if(blob.size!==h.bytes||!h.bytes||h.bytes>cap||fileType(h.name)!==h.mime)throw Error('文件响应与所选素材不一致。')
 const f=new File([blob],h.name,{type:h.mime})
 if(h.mime.startsWith('image/'))return importMaterial(f)
 const base={id:crypto.randomUUID(),prompt:h.name,createdAt:Date.now()}
 if(h.mime==='text/plain'){const s=new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer());if(!s.trim())throw Error('文本为空，请选取有内容的作品。');return {...base,kind:3,source:s}}
 if(h.mime!=='video/mp4')throw Error('不支持的作品类型。')
 const header=new Uint8Array(await f.slice(0,16).arrayBuffer());if(header.length<16||String.fromCharCode(...header.subarray(4,8))!=='ftyp')throw Error('MP4 文件头不正确。')
 const source=await new Promise<string>((ok,no)=>{const r=new FileReader();r.onload=()=>typeof r.result==='string'?ok(r.result):no(Error('无法创建本机副本。'));r.onerror=()=>no(Error('读取文件失败。'));r.readAsDataURL(f)})
 return {...base,kind:2,source}
}
export function addAssetCopy(ws:Workspace,w:Work,target?:WorkTarget):Workspace{
 if(!validWork(w)||!archiveKind(w)||ws.works.some(x=>x.id===w.id)||ws.works.length>=maxWorks)throw Error('本机作品库已满或作品无效，没有保存或替换其他作品。')
 const works=[w,...ws.works],projects=target?changeStageAssetReference(ws.projects,works,target.projectId,target.stageId,w.id,'attach'):ws.projects
 const next={...ws,works,projects};if(!historyWorkspaceFits(next))throw Error('本机工作区将超出 48 MiB，未写入。');return next
}

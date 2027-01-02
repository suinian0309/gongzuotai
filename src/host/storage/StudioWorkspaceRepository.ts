import type Database from 'better-sqlite3'
import {isDeepStrictEqual} from 'node:util'
import {emptyWorkspace,normalizeWorkspace,maxWorks,type Workspace} from '../../studio/workspace'
import {maxProjects} from '../../studio/workflows'
import {maxBatchJobs} from '../../studio/batchQueue'
import {loadEcomDocument} from '../../studio/editors/ecomModel'
import {normalizeGraphicDocument} from '../../studio/editors/graphicDocument'
import {normalizeArticleDraft} from '../../studio/editors/articleDraft'
import {normalizeStoryboard,storyboardDocumentFits} from '../../studio/editors/storyboard'
import {readBook} from '../../studio/editors/book'

export const STUDIO_WORKSPACE_SCHEMA=1 as const
export const MAX_STUDIO_WORKSPACE_BYTES=48*1024*1024
export const MAX_STUDIO_WORKSPACE_LOGS=2000
const MAX_NODES=200_000
const MAX_DEPTH=24
type ObjectRecord=Record<string,unknown>
export type StudioWorkspaceRecord={schema:typeof STUDIO_WORKSPACE_SCHEMA;revision:number;updatedAt:string|null;workspace:Workspace}
type Row={schema_version:number;revision:number;updated_at:string;snapshot_json:string}

export class StudioWorkspaceValidationError extends Error {
  constructor(message='工作区数据不符合当前版本的存储格式，请保留本地副本。'){
    super(message);this.name='StudioWorkspaceValidationError'
  }
}
export class StudioWorkspaceConflictError extends Error {
  constructor(public readonly currentRevision:number){
    super('工作区已由另一客户端更新，请重新加载后处理冲突。');this.name='StudioWorkspaceConflictError'
  }
}
function invalid(message?:string):never{throw new StudioWorkspaceValidationError(message)}
function record(v:unknown):v is ObjectRecord{
  return !!v&&typeof v==='object'&&!Array.isArray(v)&&(Object.getPrototypeOf(v)===Object.prototype||Object.getPrototypeOf(v)===null)
}
const deniedKeys=new Set(['apikey','accesskey','secretkey','accesskeyid','accesskeysecret','token','accesstoken','refreshtoken','idtoken','clientsecret','appsecret','password','passphrase','authorization','cookie','cookies','credential','credentials','sessiontoken','sessionsecret','privatekey','secret','signingkey','mcpkey','bearertoken','codeverifier','pkceverifier','sessionid','__proto__','prototype','constructor'])
const deniedUrlKeys=new Set(['token','accesstoken','auth','authorization','apikey','key','accesskey','signature','sig','credential','session','sessionid','sas','xamzsignature','xamzcredential','xamzsecuritytoken','xgoogsignature','xgoogcredential','xgoogsecuritytoken'])
const cleanKey=(s:string)=>s.toLowerCase().replace(/[^a-z0-9_]/g,'').replace(/_/g,'')
const forbiddenKey=(key:string)=>deniedKeys.has(cleanKey(key))||['__proto__','prototype','constructor'].includes(key)

// Only known data fields pass the projection below; explicit secret-bearing
// metadata is rejected even in imported editor documents. Free-form creative
// text is not inspected for arbitrary words that might resemble credentials.
function inspectShape(input:unknown){
  let nodes=0,bytes=0
  const parents=new Set<object>()
  const visit=(v:unknown,depth:number)=>{
    if(++nodes>MAX_NODES||depth>MAX_DEPTH)invalid('工作区结构过大，无法保存。')
    if(v===undefined||v===null||typeof v==='boolean')return
    if(typeof v==='number'){if(!Number.isFinite(v))invalid();return}
    if(typeof v==='string'){
      bytes+=Buffer.byteLength(v,'utf8')
      if(bytes>MAX_STUDIO_WORKSPACE_BYTES)invalid('工作区超过 48 MiB，请将大素材留在本地或单独备份。')
      return
    }
    if(typeof v!=='object'||(!Array.isArray(v)&&!record(v))||parents.has(v))invalid()
    parents.add(v)
    if(Array.isArray(v))for(const item of v)visit(item,depth+1)
    else for(const [key,item] of Object.entries(v)){
      if(forbiddenKey(key))invalid('工作区不能包含登录凭证或密钥配置。')
      // Count key storage as well to bound inputs with many large keys.
      bytes+=Buffer.byteLength(key,'utf8')
      if(bytes>MAX_STUDIO_WORKSPACE_BYTES)invalid('工作区超过 48 MiB。')
      visit(item,depth+1)
    }
    parents.delete(v)
  }
  visit(input,0)
}

function serialize(value:unknown):string {
  let json:string
  try{json=JSON.stringify(value)}catch{invalid()}
  if(typeof json!=='string'||Buffer.byteLength(json,'utf8')>MAX_STUDIO_WORKSPACE_BYTES)invalid('工作区超过 48 MiB。')
  return json
}
function rejectCredentialUrl(value:string){
  if(!/^https:\/\//i.test(value))return
  let url:URL
  try{url=new URL(value)}catch{invalid()}
  if(url.protocol!=='https:'||url.username||url.password||url.hash)invalid('含访问凭证或片段的远程素材请保留在本地。')
  let bad=false
  url.searchParams.forEach((_,key)=>{if(deniedUrlKeys.has(cleanKey(key)))bad=true})
  if(bad)invalid('带签名或访问凭证的远程素材请保留在本地。')
}

// Reject silent loss (including unknown keys and altered existing values);
// newly added fields from a bounded, known editor normalizer are allowed.
function requirePreserved(input:unknown,projected:unknown):void{
  if(input===projected)return
  if(Array.isArray(input)){
    if(!Array.isArray(projected)||projected.length!==input.length)invalid()
    input.forEach((x,i)=>requirePreserved(x,projected[i]));return
  }
  if(record(input)&&record(projected)){
    for(const key of Object.keys(input)){
      if(!Object.prototype.hasOwnProperty.call(projected,key))invalid()
      requirePreserved(input[key],projected[key])
    }
    return
  }
  invalid()
}
function projectDocument(type:string,document:ObjectRecord):ObjectRecord{
  switch(type){
    case 'ecom': return loadEcomDocument(document)
    case 'graphic': return normalizeGraphicDocument(document)
    case 'gzh': return {...normalizeArticleDraft(document)}
    case 'comic': case 'storybook':return readBook(document,type==='comic')
    case 'video': {
      const draft=normalizeStoryboard(document)
      if(!storyboardDocumentFits(draft))invalid('视频分镜超过文档上限。')
      return draft
    }
    default: return invalid('当前工坊尚不支持 Host 项目文档同步。')
  }
}

export function normalizeStudioWorkspace(input:unknown):Workspace {
  if(!record(input)||!Array.isArray(input.works)||!Array.isArray(input.projects)||!Array.isArray(input.logs)||
    (input.task!==null&&!record(input.task))||(input.batchQueue!==undefined&&!Array.isArray(input.batchQueue)))invalid()
  if(input.works.length>maxWorks||input.projects.length>maxProjects||
    input.logs.length>MAX_STUDIO_WORKSPACE_LOGS||(Array.isArray(input.batchQueue)&&input.batchQueue.length>maxBatchJobs))
    invalid('工作区记录数超过可同步上限，请保留本地副本。')
  inspectShape(input)
  const original=JSON.parse(serialize(input)) as ObjectRecord
  const projected=normalizeWorkspace(original)
  projected.projects=projected.projects.map(p=>{
    if(p.document===undefined)return p
    return {...p,document:projectDocument(p.type,p.document)}
  })
  const seenWorkIds=new Set<string>()
  for(const w of projected.works){
    if(!/^[A-Za-z0-9_:-]{1,256}$/.test(w.id)||seenWorkIds.has(w.id)||w.prompt.length>32768||w.createdAt<0)invalid()
    seenWorkIds.add(w.id)
    if(w.kind!==3)rejectCredentialUrl(w.source)
  }
  // The frontend's canonical serializer handles known queue fields, including
  // stale outcome messages; preserve actual queued/running state on Host read.
  requirePreserved(original,projected)
  serialize(projected)
  return projected
}

export class StudioWorkspaceRepository {
  constructor(private readonly db:Database.Database){
    // Dedicated singleton table; never migrate, drop or overwrite original
    // app_settings, creation, assets, or project tables.
    db.exec(`CREATE TABLE IF NOT EXISTS studio_workspace_snapshot(
      singleton_id INTEGER PRIMARY KEY CHECK(singleton_id = 1),
      schema_version INTEGER NOT NULL CHECK(schema_version >= 1),
      revision INTEGER NOT NULL CHECK(revision > 0),
      updated_at TEXT NOT NULL,
      snapshot_json TEXT NOT NULL
    )`)
  }

  private row():Row|undefined{
    return this.db.prepare('SELECT schema_version,revision,updated_at,snapshot_json FROM studio_workspace_snapshot WHERE singleton_id=1').get() as Row|undefined
  }

  private revision(row:Row|undefined):number{
    if(!row)return 0
    if(row.schema_version!==STUDIO_WORKSPACE_SCHEMA||!Number.isSafeInteger(row.revision)||row.revision<1)
      invalid('Host 工作区版本不兼容，请保留现有数据。')
    return row.revision
  }

  private readRecord(row:Row|undefined):StudioWorkspaceRecord{
    const revision=this.revision(row)
    if(!row)return {schema:STUDIO_WORKSPACE_SCHEMA,revision,updatedAt:null,workspace:emptyWorkspace()}
    if(Buffer.byteLength(row.snapshot_json,'utf8')>MAX_STUDIO_WORKSPACE_BYTES)invalid()
    let snapshot:unknown
    try{snapshot=JSON.parse(row.snapshot_json)}catch{invalid('已保存的 Host 工作区损坏，未覆盖原数据。')}
    return {schema:STUDIO_WORKSPACE_SCHEMA,revision,updatedAt:row.updated_at,workspace:normalizeStudioWorkspace(snapshot)}
  }

  get():StudioWorkspaceRecord{return this.readRecord(this.row())}

  save(expectedRevision:unknown,input:unknown):StudioWorkspaceRecord{
    if(typeof expectedRevision!=='number'||!Number.isSafeInteger(expectedRevision)||expectedRevision<0||expectedRevision>=Number.MAX_SAFE_INTEGER)
      invalid('无效的工作区修订版本。')
    const workspace=normalizeStudioWorkspace(input),snapshot=serialize(workspace)
    // One transaction checks schema and revision, and CAS compares the same
    // row again in UPDATE. Two writers cannot overwrite the same revision.
    const write=this.db.transaction(()=>{
      const row=this.row(),current=this.revision(row)
      if(row&&expectedRevision<=current){
        // Validate the existing snapshot too: a damaged row is not repairable
        // by autosave. An equivalent state is a read, not a newer revision.
        const saved=this.readRecord(row)
        const comparable=(value:Workspace)=>({...value,batchQueue:value.batchQueue??[]})
        if(isDeepStrictEqual(comparable(saved.workspace),comparable(workspace)))return saved
      }
      if(current!==expectedRevision)throw new StudioWorkspaceConflictError(current)
      const revision=current+1,updatedAt=new Date().toISOString()
      if(row){
        const result=this.db.prepare(`UPDATE studio_workspace_snapshot
          SET schema_version=?,revision=?,updated_at=?,snapshot_json=?
          WHERE singleton_id=1 AND revision=? AND schema_version=?`)
          .run(STUDIO_WORKSPACE_SCHEMA,revision,updatedAt,snapshot,current,STUDIO_WORKSPACE_SCHEMA)
        if(result.changes!==1)throw new StudioWorkspaceConflictError(this.revision(this.row()))
      }else{
        const result=this.db.prepare(`INSERT INTO studio_workspace_snapshot
          (singleton_id,schema_version,revision,updated_at,snapshot_json) VALUES(1,?,?,?,?)
          ON CONFLICT(singleton_id) DO NOTHING`).run(STUDIO_WORKSPACE_SCHEMA,revision,updatedAt,snapshot)
        if(result.changes!==1)throw new StudioWorkspaceConflictError(this.revision(this.row()))
      }
      return {schema:STUDIO_WORKSPACE_SCHEMA,revision,updatedAt,workspace}
    })
    return write.immediate()
  }
}

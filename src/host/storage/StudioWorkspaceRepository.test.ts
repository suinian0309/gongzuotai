import Database from 'better-sqlite3'
import {afterEach,beforeEach,expect,it} from 'vitest'
import {StudioWorkspaceRepository,StudioWorkspaceConflictError,StudioWorkspaceValidationError,normalizeStudioWorkspace} from './StudioWorkspaceRepository'
import {emptyWorkspace} from '../../studio/workspace'
import {createStudioProject} from '../../studio/workflows'
import {enqueueBatchJobs,startBatchJob} from '../../studio/batchQueue'

let db:Database.Database
beforeEach(()=>{db=new Database(':memory:')})
afterEach(()=>db.close())
it('uses an isolated durable singleton and optimistic revision CAS',()=>{
 db.exec('CREATE TABLE unrelated(key TEXT); INSERT INTO unrelated VALUES(\'keep\')')
 const a=new StudioWorkspaceRepository(db),b=new StudioWorkspaceRepository(db)
 expect(a.get()).toMatchObject({schema:1,revision:0,updatedAt:null})
 const saved=a.save(0,{...emptyWorkspace(),projects:[createStudioProject('graphic','新项目')]})
 expect(saved.revision).toBe(1)
 expect(b.get().workspace).toEqual(saved.workspace)
 expect(()=>b.save(0,emptyWorkspace())).toThrow(StudioWorkspaceConflictError)
 expect(b.save(1,emptyWorkspace()).revision).toBe(2)
 expect(db.prepare('SELECT key FROM unrelated').all()).toEqual([{key:'keep'}])
})
it('rejects credentials, unrecognized fields and signed remote material URLs without replacing previous snapshot',()=>{
 const repo=new StudioWorkspaceRepository(db)
 const baseline=repo.save(0,emptyWorkspace())
 expect(()=>repo.save(1,{...emptyWorkspace(),apiKey:'test'})).toThrow(StudioWorkspaceValidationError)
 const decorated={...createStudioProject('graphic','新项目'),document:{token:'test'}}
 expect(()=>repo.save(1,{...emptyWorkspace(),projects:[decorated]})).toThrow(StudioWorkspaceValidationError)
 expect(()=>repo.save(1,{...emptyWorkspace(),other:{note:'x'}})).toThrow(StudioWorkspaceValidationError)
 expect(()=>repo.save(1,{...emptyWorkspace(),works:[{id:'asset-1',kind:1,prompt:'素材',createdAt:1,source:'https://example.org/image?token=hidden'}]})).toThrow(StudioWorkspaceValidationError)
 expect(repo.get()).toEqual(baseline)
})
it('keeps in-flight state durable and does not submit or replay work on read',()=>{
 const queue=startBatchJob(enqueueBatchJobs([],[{id:'queued',kind:'image',prompt:'测试',model:'mock'}],10),'queued',20)
 const repo=new StudioWorkspaceRepository(db)
 repo.save(0,{...emptyWorkspace(),batchQueue:queue})
 expect(repo.get().workspace.batchQueue?.[0]).toMatchObject({id:'queued',status:'running',attempt:1})
})
it('permits deterministic legacy document additions while refusing changes to supplied content',()=>{
 const project={...createStudioProject('storybook','新项目'),document:{title:'绘本',author:'',comic:false,characters:[],pages:[{caption:'第一幕',panels:[{scene:'树林',speech:'',character:'',image:''}]}]}}
 const w=normalizeStudioWorkspace({...emptyWorkspace(),projects:[project]})
 expect(w.projects[0].document?.pages).toEqual([expect.objectContaining({id:'legacy-page-0',panels:[expect.objectContaining({id:'legacy-panel-0-0',scene:'树林'})]})])
})
it('does not overwrite an unsupported stored schema',()=>{
 const repo=new StudioWorkspaceRepository(db)
 repo.save(0,emptyWorkspace())
 db.prepare('UPDATE studio_workspace_snapshot SET schema_version=2').run()
 expect(()=>repo.get()).toThrow(StudioWorkspaceValidationError)
 expect(()=>repo.save(1,emptyWorkspace())).toThrow(StudioWorkspaceValidationError)
 expect(db.prepare('SELECT schema_version FROM studio_workspace_snapshot').get()).toEqual({schema_version:2})
})
it('does not advance an existing revision for a content-identical save',()=>{
 const a=new StudioWorkspaceRepository(db),b=new StudioWorkspaceRepository(db)
 const saved=a.save(0,{...emptyWorkspace(),works:[{id:'draft',kind:3,prompt:'正文',createdAt:1,source:'同一文稿'}]})
 const unchanged={logs:[],projects:[],task:null,works:[{source:'同一文稿',createdAt:1,prompt:'正文',kind:3 as const,id:'draft'}],batchQueue:[]}
 expect(b.save(saved.revision,unchanged)).toEqual(saved)
 // A stale but identical save has no mutation to conflict with; future
 // revisions and stale, differing writes cannot bypass CAS.
 expect(a.save(0,unchanged)).toEqual(saved)
 expect(()=>a.save(2,unchanged)).toThrow(StudioWorkspaceConflictError)
 expect(()=>a.save(0,{...unchanged,works:[]})).toThrow(StudioWorkspaceConflictError)
 expect(a.get()).toEqual(saved)
 const changed=a.save(saved.revision,{...unchanged,works:[]})
 expect(changed.revision).toBe(2)
 expect(()=>b.save(saved.revision,unchanged)).toThrow(StudioWorkspaceConflictError)
})
it('does not replace malformed current content even when the caller has the current revision',()=>{
 const repo=new StudioWorkspaceRepository(db)
 repo.save(0,emptyWorkspace())
 db.prepare('UPDATE studio_workspace_snapshot SET snapshot_json=?').run('corrupt fixture')
 expect(()=>repo.save(1,emptyWorkspace())).toThrow(StudioWorkspaceValidationError)
 expect(db.prepare('SELECT snapshot_json FROM studio_workspace_snapshot').get()).toEqual({snapshot_json:'corrupt fixture'})
})

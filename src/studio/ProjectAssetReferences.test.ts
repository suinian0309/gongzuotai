import {describe,expect,it} from 'vitest'
import {assetDeletionImpact,assetReferenceProblem,assetUsages,displayAssetUsageIndex,changeStageAssetReference as change,projectDeletionMessage,workBelongsToProject,workOrigin} from './ProjectAssetReferences'
import {applyProjectArchive,exportProjectArchive,readProjectArchive,undoProjectImport} from './ProjectTransfer'
import {emptyWorkspace,type Work} from './workspace'
import {createStudioProject,updateProjectStage,type StudioProject} from './workflows'

function fixtures(){
 const ws=emptyWorkspace(),a={...createStudioProject('gzh','源工程A'),id:'private-origin-01',document:{privateNote:'源工程隐藏稿件'}},b={...createStudioProject('video','目标工程B'),id:'destination-02',document:{notes:'目标独立工作'}}
 const asset:Work={id:'private-origin-01-asset',kind:3,prompt:'标题草稿',source:'我愿分享给目标工程的文稿',createdAt:1,link:{projectId:a.id,stageId:a.stages[0].id}}
 const other:Work={id:'private-origin-01-other',kind:3,prompt:'未知内容',source:'另一个不应携带的原工程作品',createdAt:2,link:asset.link}
 const original=updateProjectStage(a,a.stages[0].id,{workIds:[asset.id,other.id],status:'done'})
 ws.works=[asset,other];ws.projects=[original,b]
 return {ws,a:original,b,asset,other,stage:b.stages[0].id}
}
describe('cross-project material references',()=>{
 it('reuses one local Work, no extra requests or changes to original project',()=>{
  const {ws,a,b,stage,asset}=fixtures(),prior=JSON.stringify(ws)
  const projects=change(ws.projects,ws.works,b.id,stage,asset.id,'attach')
  expect(projects[0]).toBe(a);expect(projects[1].stages[0].workIds).toEqual([asset.id])
  expect(ws.works).toHaveLength(2);expect(JSON.stringify(ws)).toBe(prior)
  expect(projects[1].stages[0].status).toBe('todo');expect(projects[1].document).toBe(b.document)
  expect(assetUsages(projects,asset.id)).toHaveLength(2)
  expect(workBelongsToProject(projects,asset,b.id)).toBe(true);expect(workOrigin(projects,asset)).toContain(a.title)
  expect(change(projects,ws.works,b.id,stage,asset.id,'attach')).toBe(projects)
 })
 it('exports B projection without source project/work IDs, other files or checkpoints; import copies only linked payload',()=>{
  const {ws,a,b,stage,asset,other}=fixtures()
  const linked=change(ws.projects,ws.works,b.id,stage,asset.id,'attach')
  const checkpointB:StudioProject={...linked[1],checkpoints:[{id:'older',name:'历史不导出',title:a.id,savedAt:1,stages:[],media:[]}]}
  const archive=exportProjectArchive({...ws,projects:[a,checkpointB]},b.id),decoded=readProjectArchive(archive)
  expect(archive).not.toContain(a.id);expect(archive).not.toContain(a.title);expect(archive).not.toContain(other.source)
  expect(archive).not.toContain('历史不导出');expect(archive).not.toContain('checkpoints');expect(archive).not.toContain('源工程隐藏稿件')
  expect(decoded.works).toHaveLength(1);expect(decoded.works[0].source).toBe(asset.source)
  expect(decoded.works[0].link).toBeUndefined();expect(decoded.works[0].id).not.toBe(asset.id)
  expect(decoded.project.stages[0].workIds).toEqual([decoded.works[0].id])
  const imported=applyProjectArchive({...ws,projects:linked},decoded,'copy')
  expect(imported.receipt?.works[0].id).not.toBe(asset.id);expect(imported.workspace.works.at(-2)).toBe(asset)
  expect(imported.receipt?.project.stages[0].workIds).toEqual([imported.receipt?.works[0].id])
  expect(undoProjectImport(imported.workspace,imported.receipt!)).toEqual({...ws,projects:linked})
 })
 it('projects document clip references independently and keeps latest B edits on detach',()=>{
  const {ws,a,b,stage,asset}=fixtures()
  const projects=change(ws.projects,ws.works,b.id,stage,asset.id,'attach')
  const updated={...projects[1],document:{shots:[{clipWorkId:asset.id}],changed:'later edit'},stages:[{...projects[1].stages[0],prompt:'new target prompt',status:'done' as const},...projects[1].stages.slice(1)]}
  const detached=change([a,updated],ws.works,b.id,stage,asset.id,'detach')
  expect(detached[0]).toBe(a);expect(detached[1].document).toBe(updated.document)
  expect(detached[1].stages[0].status).toBe('done');expect(detached[1].stages[0].prompt).toBe('new target prompt')
  expect(detached[1].stages[0].workIds).toEqual([])
  expect(assetDeletionImpact({...ws,projects:detached},asset.id).usages).toHaveLength(2)
  const archive=readProjectArchive(exportProjectArchive({...ws,projects:detached},b.id))
  expect((archive.project.document?.shots as {clipWorkId:string}[])[0].clipWorkId).toBe(archive.works[0].id)
  const final=change([a,projects[1]],ws.works,b.id,stage,asset.id,'detach')
  expect(workBelongsToProject(final,asset,b.id)).toBe(false)
  expect(ws.works[0]).toBe(asset);expect(readProjectArchive(exportProjectArchive({...ws,projects:final},b.id)).works).toHaveLength(0)
 })
 it('rejects missing/remote/invalid local media and permits unlink of stale IDs',()=>{
  const {ws,b,stage,asset}=fixtures()
  expect(()=>change(ws.projects,ws.works,b.id,stage,'not-local','attach')).toThrow('当前素材库')
  const url={...asset,kind:1 as const,source:'https://example.invalid/image.png'}
  expect(assetReferenceProblem(url)).toContain('远程')
  expect(()=>change(ws.projects,[url],b.id,stage,asset.id,'attach')).toThrow('远程')
  const bad={...asset,kind:1 as const,source:'data:image/png;base64,YmFkLWltYWdl'}
  expect(assetReferenceProblem(bad)).toBeTruthy()
  expect(()=>change(ws.projects,ws.works,b.id,'missing-stage',asset.id,'attach')).toThrow('不存在')
  const stale={...b,stages:b.stages.map((s,i)=>i?s:{...s,workIds:['missing']})}
  expect(change([stale],[],b.id,stage,'missing','detach')[0].stages[0].workIds).toEqual([])
  expect(()=>exportProjectArchive({...ws,projects:[stale]},b.id)).toThrow('缺失作品')
 })
 it('prevents destructive removal from shared stages, editor documents or incomplete active queues',()=>{
  const {ws,a,b,stage,asset}=fixtures()
  const projects=change(ws.projects,ws.works,b.id,stage,asset.id,'attach')
  const impact=assetDeletionImpact({...ws,projects},asset.id)
  expect(impact.blocked).toBe(true);expect(impact.message).toContain('2 处')
  expect(projectDeletionMessage(projects,ws.works,a.id)).toContain('其他 1 个工程')
  const withoutProjects={...ws,projects:[]}
  expect(assetDeletionImpact(withoutProjects,asset.id).blocked).toBe(false)
  const queue={...withoutProjects,batchQueue:[{id:'q',kind:'image' as const,model:'local-fixture',prompt:'',status:'queued' as const,createdAt:2,updatedAt:2,attempt:0,referenceWorkId:asset.id}]}
  expect(assetDeletionImpact(queue,asset.id).activeQueue).toBe(true)
 })
 it('caches UI counts only; deletion checks fresh references even for a reused array identity',()=>{
  const {ws,b,stage,asset}=fixtures()
  const first=displayAssetUsageIndex(ws.projects)
  expect(first.get(asset.id)).toHaveLength(1);expect(displayAssetUsageIndex(ws.projects)).toBe(first)
  // Deliberately violate the UI's immutable-state convention to test the destructive guard.
  ws.projects[1]=updateProjectStage(b,stage,{workIds:[asset.id]})
  expect(displayAssetUsageIndex(ws.projects).get(asset.id)).toHaveLength(1)
  expect(assetDeletionImpact(ws,asset.id).usages).toHaveLength(2)
  expect(assetDeletionImpact(ws,asset.id).blocked).toBe(true)
  expect(displayAssetUsageIndex([...ws.projects]).get(asset.id)).toHaveLength(2)
 })
})
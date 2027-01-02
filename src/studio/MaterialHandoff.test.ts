import {describe,expect,it,vi} from 'vitest'
import {createStudioProject} from './workflows'
import {emptyWorkspace,type Work} from './workspace'
import {buildMaterialHandoff,encodeMaterialHandoff,readMaterialHandoff,inspectHandoffFile,handoffImageLimit,handoffVideoLimit} from './MaterialHandoff'

const pngHead=Uint8Array.from([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82,0,0,0,2,0,0,0,3])
const png='data:image/png;base64,'+btoa(String.fromCharCode(...pngHead))
const mp4Head=Uint8Array.from([0,0,0,24,102,116,121,112,105,115,111,109])
const hugeVideo='data:video/mp4;base64,'+btoa(String.fromCharCode(...mp4Head))+'AAAA'.repeat(9*1024*1024)
function videoFixture(){
 const ws=emptyWorkspace(),project=createStudioProject('video','不能导出的项目名')
 const link={projectId:project.id,stageId:project.stages[0]!.id}
 ws.projects=[project]
 const work=(id:string,kind:1|2,source:string):Work=>({id,kind,source,prompt:'不能带出的提示词',createdAt:1,link})
 ws.works=[work('original-video-private-id',2,hugeVideo),work('original-image-private-id',1,'https://private.example/file.png?signature=private-secret')]
 project.stages[0]!.workIds=['original-video-private-id','missing-private-id']
 project.document={notes:'C:/private/name',apiKey:'synthetic-private-secret',shots:[{image:png,clipWorkId:'missing-clip-private-id'}],versions:[{label:'private-name',shots:[{clipWorkId:'original-video-private-id'}]}]}
 return {ws,project}
}
describe('material-only handoff list',()=>{
 it('exports only bounded positional metadata even for >24 MiB video and external URLs; reports missing links',()=>{
  const {ws,project}=videoFixture(),manifest=buildMaterialHandoff(ws,project.id)
  const raw=encodeMaterialHandoff(manifest)
  expect(raw.length).toBeLessThan(2048)
  for(const privateValue of ['private-id','private.example','private-secret','C:/private','不能导出','不能带出','data:video','data:image',project.id])
   expect(raw).not.toContain(privateValue)
  expect(manifest.entries).toEqual(expect.arrayContaining([
   expect.objectContaining({location:'stage-work',kind:'video',source:'embedded',bytes:27*1024*1024+12}),
   expect.objectContaining({location:'stage-work',source:'missing'}),
   expect.objectContaining({location:'project-work',kind:'image',source:'external'}),
   expect.objectContaining({location:'storyboard-image',source:'embedded',width:2,height:3}),
   expect.objectContaining({location:'storyboard-video',source:'missing'}),
   expect.objectContaining({location:'storyboard-version-video',source:'embedded'}),
  ]))
  expect(readMaterialHandoff(raw)).toEqual(manifest)
 })
 it('requires strict manifest fields, enums, positive bounded positions, and no duplicates',()=>{
  const {ws,project}=videoFixture(),base=buildMaterialHandoff(ws,project.id),entry=base.entries[0]!
  for(const malformed of [
   {...base,url:'https://bad.example/?sig=secret'},
   {...base,projectType:'C:/Users/example'},
   {...base,entries:[{...entry,position:[1,0]}]},
   {...base,entries:[{...entry,location:'https://bad.example'}]},
   {...base,entries:[{...entry,source:'external'}]},
   {...base,entries:[{...entry,filename:'private-name.mp4'}]},
   {...base,entries:[entry,entry]},
  ])expect(()=>readMaterialHandoff(JSON.stringify(malformed))).toThrow()
  expect(()=>readMaterialHandoff(' '.repeat(512*1024+1))).toThrow()
 })
 it('includes editor image positions but not names, other project works, or empty planned placeholders',()=>{
  const ws=emptyWorkspace(),project=createStudioProject('ecom','本地私密商品名称')
  project.document={products:[{name:'secret-store-001',photo:png,variants:{hero:{source:png},detail:{source:''},scene:{source:'file:///D:/path'}}}]}
  ws.projects=[project];ws.works=[{id:'unlinked',kind:1,source:png,prompt:'',createdAt:0}]
  const result=buildMaterialHandoff(ws,project.id)
  expect(result.entries.map(e=>[e.location,e.position,e.source])).toEqual([
   ['ecom-photo',[1],'embedded'],['ecom-variant',[1,1],'embedded'],['ecom-variant',[1,3],'external']
  ])
  expect(encodeMaterialHandoff(result)).not.toContain('secret-store')
 })
 it('reads only a bounded file header even when mapping a large local video',async()=>{
  const slice=vi.fn((start:number,end:number)=>new Blob([mp4Head]).slice(start,end))
  const file={size:26*1024*1024,type:'video/mp4',slice} as unknown as File
  expect(await inspectHandoffFile(file,'video')).toMatchObject({bytes:26*1024*1024,mime:'video/mp4'})
  expect(slice).toHaveBeenCalledExactlyOnceWith(0,65536)
  await expect(inspectHandoffFile({...file,size:handoffVideoLimit+1} as File,'video')).rejects.toThrow()
 })
 it('rejects wrong kinds, mismatched MIME, and excessive image sizes; maps but never decodes unsafe dimensions',async()=>{
  expect(await inspectHandoffFile(new File([pngHead],'image.png',{type:'image/png'}),'image')).toEqual({mime:'image/png',bytes:24,width:2,height:3,canPreview:true})
  await expect(inspectHandoffFile(new File([pngHead],'video.mp4',{type:'video/mp4'}),'video')).rejects.toThrow()
  const bytes=pngHead.slice();new DataView(bytes.buffer).setUint32(16,100000)
  expect(await inspectHandoffFile(new File([bytes],'large.png',{type:'image/png'}),'image')).toMatchObject({width:100000,canPreview:false})
  new DataView(bytes.buffer).setUint32(20,100000)
  expect(await inspectHandoffFile(new File([bytes],'large.png',{type:'image/png'}),'image')).toMatchObject({canPreview:false})
  const file={size:handoffImageLimit+1,type:'image/png',slice:()=>{throw Error('must not read')}} as unknown as File
  await expect(inspectHandoffFile(file,'image')).rejects.toThrow('上限')
 })
})

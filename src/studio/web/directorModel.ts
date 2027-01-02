import {projectFromBrief} from '../brief'
import {maxDirectorScript,scriptCues,applyCues,type DirectorCue} from '../editors/storyboardDirector'
import {normalizeStoryboard,storyboardDocumentFits,storyboardShotTypes,storyboardMovements,totalSeconds,type Shot,type Storyboard} from '../editors/storyboard'
import type {StudioProject} from '../workflows'
import {createDefaultNineGridAngles} from './aidNineGridCameraAngles'

export const cameraAngles=createDefaultNineGridAngles()
type ShotType=typeof storyboardShotTypes[number]
type Movement=typeof storyboardMovements[number]
type Template={id:string;label:string;summary:string;question:string;detailLabel:string;beats:readonly {name:string;instruction:string;type:ShotType;movement:Movement;angle:number}[]}
export const directorCategories:readonly Template[]=[
 {id:'product',label:'产品导演',summary:'需求 → 实操 → 细节 → 可验证结论',question:'哪个真实功能值得观众看懂？有什么可核实的操作或样本？',detailLabel:'已核实功能 / 使用步骤',beats:[
  {name:'真实使用场景',instruction:'先呈现用户的实际使用情境与要解决的问题；不要编造故障或数据。',type:'全景',movement:'固定',angle:3},
  {name:'实操演示',instruction:'展示已确认操作步骤中的关键动作，保留真实物件的尺寸与外观。',type:'中景',movement:'推进',angle:0},
  {name:'材料与细节',instruction:'拍摄有授权的实物细节或实际观察到的结果。数字、性能和前后对比须另行核实。',type:'特写',movement:'固定',angle:4},
  {name:'结果与行动',instruction:'回到使用者视角，说明可验证的使用结果或下一步。不得承诺未证实收益。',type:'近景',movement:'拉远',angle:1}]},
 {id:'commerce',label:'电商导演',summary:'问题钩子 → 商品主体 → 真实卖点 → 购买信息',question:'已确认的商品规格、到手价或活动规则是什么？未知就明确待核实。',detailLabel:'商品规格 / 价格与活动依据',beats:[
  {name:'受众痛点',instruction:'从买家实际需要切入，避免制造焦虑或夸张对比。',type:'中景',movement:'推进',angle:0},
  {name:'商品展示',instruction:'呈现有权使用的商品主体和包装，不改品牌、颜色、规格。',type:'全景',movement:'横移',angle:8},
  {name:'实证卖点',instruction:'把已核实的卖点落到具体可拍画面，不绘制虚假销售数字。',type:'特写',movement:'固定',angle:4},
  {name:'下单前核对',instruction:'只展示已确认的活动和交付信息，未知价格保留待核对。',type:'近景',movement:'固定',angle:2}]},
 {id:'brand',label:'品牌导演',summary:'品牌语境 → 具体价值 → 人物故事 → 结尾',question:'品牌想表达什么价值？哪一项真实证据可以支撑？标志、肖像有无授权？',detailLabel:'品牌价值 / 可验证依据',beats:[
  {name:'品牌环境',instruction:'建立品牌实际所在的环境与视觉氛围，仅用已授权标志。',type:'远景',movement:'拉远',angle:3},
  {name:'人与品牌',instruction:'展示真实角色的一个具体行动，避免代替真实人物编造经历。',type:'中景',movement:'跟拍',angle:1},
  {name:'细节证据',instruction:'找到已核实的工艺、服务或价值体现，保留事实出处。',type:'近景',movement:'推进',angle:4},
  {name:'品牌收束',instruction:'用原有品牌口号或当事人已确认的话收束，不自行造权威背书。',type:'中景',movement:'固定',angle:0}]},
 {id:'local',label:'同城导演',summary:'地点建立 → 现场体验 → 实用信息 → 行动建议',question:'实际地点、营业/开放时间、体验和许可范围是什么？',detailLabel:'地点 / 真实开放信息 / 拍摄许可',beats:[
  {name:'地点定位',instruction:'建立实际地点的空间和环境；未确认地址不要标成事实。',type:'全景',movement:'摇镜',angle:3},
  {name:'现场体验',instruction:'记录可实际经历的路线、服务或推荐项目；避免拍摄无授权人脸。',type:'中景',movement:'跟拍',angle:8},
  {name:'实用细节',instruction:'展示已核实的交通、预约、时段或价格信息。未确认的字段待核实。',type:'近景',movement:'固定',angle:5},
  {name:'去之前再确认',instruction:'收束到实际可执行的下一步；不作虚假宣传或实时可用保证。',type:'中景',movement:'拉远',angle:2}]},
 {id:'drama',label:'剧情短剧',summary:'角色入场 → 冲突 → 变化 → 结尾',question:'主角的核心欲望、冲突及计划结局是什么？',detailLabel:'冲突 / 转折 / 计划结局',beats:[
  {name:'角色出场',instruction:'建立用户指定角色的外观、动作与关系，保持人物一致。',type:'全景',movement:'固定',angle:3},
  {name:'冲突显现',instruction:'呈现已经设定的矛盾，给演员明确动作与对白空间。',type:'中景',movement:'推进',angle:2},
  {name:'转折反应',instruction:'用具体反应镜头表达既定的转折，不擅自更换人物、动机或剧情。',type:'特写',movement:'固定',angle:4},
  {name:'情绪收束',instruction:'落实用户计划的结局或悬念，保留需要补拍的连续性信息。',type:'近景',movement:'拉远',angle:7}]},
 {id:'pet',label:'萌宠导演',summary:'自然出场 → 可观察行为 → 互动 → 安全收尾',question:'宠物自然会做什么动作？是否允许拍摄？遇到应激如何停止？',detailLabel:'真实行为 / 动物安全说明',beats:[
  {name:'环境与主角',instruction:'在熟悉安全的环境观察真实宠物，不强迫动物出镜。',type:'全景',movement:'固定',angle:3},
  {name:'自然行为',instruction:'等待自然动作，利用距离和构图拍摄，不制造危险情境或应激。',type:'中景',movement:'跟拍',angle:8},
  {name:'可爱细节',instruction:'尊重宠物休息，拍摄已经自然出现的细节。',type:'近景',movement:'固定',angle:4},
  {name:'温和收尾',instruction:'在安全状态结束拍摄，以真实的可观察状态收尾。',type:'中景',movement:'拉远',angle:0}]}
]
export type DirectorForm={category:string;title:string;audience:string;goal:string;subject:string;scene:string;detail:string;sources:string;script:string;seconds:number;duplicates:'ask'|'keep'|'omit'}
export const directorFieldLimits={title:120,audience:180,goal:500,subject:220,scene:220,detail:300,sources:600,script:maxDirectorScript} as const
export type DirectorField=keyof typeof directorFieldLimits
export const directorFieldLabels:Record<DirectorField,string>={title:'项目名称',audience:'目标受众',goal:'创作目标',subject:'角色 / 核心主体',scene:'场景与环境',detail:'导演专属补问',sources:'素材与授权说明',script:'导演剧本'}
export const emptyDirectorForm:DirectorForm={category:'product',title:'',audience:'',goal:'',subject:'',scene:'',detail:'',sources:'',script:'',seconds:3,duplicates:'ask'}
export type DirectorPreviewShot=Shot&{cameraIndex:number}
export type DirectorPreview={source:DirectorForm;shots:DirectorPreviewShot[];duplicateCount:number;origin?:'reviewed-import'}
export const directorCategory=(id:string)=>directorCategories.find(c=>c.id===id)
export function directorMissing(f:DirectorForm,script=true){
 return (Object.keys(directorFieldLimits) as DirectorField[]).filter(k=>(script||k!=='script')&&!f[k].trim()).map(k=>k==='detail'?directorCategory(f.category)?.detailLabel||directorFieldLabels[k]:directorFieldLabels[k])
}
export function validateDirectorForm(value:unknown,complete=false,script=true):DirectorForm{
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('导演草稿格式无效')
 const v=value as Record<string,unknown>,category=directorCategory(String(v.category??''))
 if(!category||typeof v.seconds!=='number'||!Number.isFinite(v.seconds)||v.seconds<.5||v.seconds>30||!['ask','keep','omit'].includes(String(v.duplicates)))throw Error('导演分类或镜头时长无效（0.5–30秒）')
 const form={...emptyDirectorForm,category:category.id,seconds:Math.round(v.seconds*10)/10,duplicates:v.duplicates as DirectorForm['duplicates']}
 for(const k of Object.keys(directorFieldLimits) as DirectorField[]){
  const text=v[k];if(typeof text!=='string'||text.length>directorFieldLimits[k])throw Error(directorFieldLabels[k]+'超过长度或格式限制，不会截断')
  form[k]=text
 }
 if(complete){const missing=directorMissing(form,script);if(missing.length)throw Error('请先补充：'+missing.join('、'))}
 return form
}
const flattened=(text:string)=>text.trim().replace(/[\r\n|｜]+/g,' ').replace(/\s{2,}/g,' ')
export function localDirectorScript(input:DirectorForm){
 const f=validateDirectorForm(input,true,false),cat=directorCategory(f.category)!
 const subject=flattened(f.subject),scene=flattened(f.scene),detail=flattened(f.detail),goal=flattened(f.goal),audience=flattened(f.audience)
 return cat.beats.map((beat,index)=>{
  const extra=index===0?'受众：'+audience+'。':index===1?'已填写的制作依据：'+detail+'。':index===2?'核对该镜证据：'+detail+'。':'目标：'+goal+'。'
  const visual=beat.name+'｜主体：'+subject+'；场景：'+scene+'。'+beat.instruction+extra
  const dialogue=index===cat.beats.length-1?'待确认结尾文案：'+goal:''
  // A cue's plain-text separator is unique; retain the role and scene as plain text.
  return '画面：'+visual+(dialogue?'｜旁白：'+dialogue:'')
 }).join('\n')
}
export function buildDirectorPreview(input:DirectorForm):DirectorPreview{
 const form=validateDirectorForm(input,true),category=directorCategory(form.category)!
 const parsed=scriptCues(form.script)
 if(parsed.error)throw Error(parsed.error)
 if(!parsed.cues.length)throw Error('至少输入一个有效的剧本镜头')
 const seen=new Set<string>(),unique:DirectorCue[]=[]
 for(const cue of parsed.cues){const exact=JSON.stringify([cue.visual,cue.dialogue]);if(!seen.has(exact)){seen.add(exact);unique.push(cue)}}
 const duplicateCount=parsed.cues.length-unique.length
 if(duplicateCount&&form.duplicates==='ask')throw Error('检测到 '+duplicateCount+' 个完全相同段落，请明确选择保留有意重复，或仅保留首次。原剧本不会删减。')
 const chosen=form.duplicates==='omit'?unique:parsed.cues
 const prepared=applyCues(normalizeStoryboard(undefined),chosen,new Set(chosen.map(c=>c.key)),form.seconds)
 if(prepared.added!==chosen.length)throw Error(prepared.message||'镜头拆分未完成')
 const shots=prepared.doc.shots.map((shot,index)=>{
   const beat=category.beats[index%category.beats.length]!
   return {...shot,title:shot.title||beat.name,type:beat.type,movement:beat.movement,cameraIndex:beat.angle,notes:beat.name+'：'+beat.instruction}
 })
 return {source:form,shots,duplicateCount}
}
export function directorProject(preview:DirectorPreview):StudioProject{
 const f=validateDirectorForm(preview.source,true)
 if(!preview.shots.length||preview.shots.length>100)throw Error('镜头数量无效')
 const known=buildDirectorPreview(f).shots
 if(known.length!==preview.shots.length||known.some((s,i)=>s.sourceSegment!==preview.shots[i]?.sourceSegment))throw Error('剧本和预览镜头已不一致，请重新拆分')
 const shots:Shot[]=preview.shots.map(s=>{
   if(!Number.isSafeInteger(s.cameraIndex)||s.cameraIndex<0||s.cameraIndex>=cameraAngles.length||
     !storyboardShotTypes.includes(s.type as ShotType)||!storyboardMovements.includes(s.movement as Movement)||
     !Number.isFinite(s.seconds)||s.seconds<.5||s.seconds>30||!s.title.trim()||s.title.length>120||s.visual.length>4000||s.dialogue.length>3000||(!s.visual.trim()&&!s.dialogue.trim()))throw Error('镜头资料无效，请补充名称、画面/对白及时长')
   return {id:s.id,sourceSegment:s.sourceSegment,clipRevision:s.clipRevision,title:s.title.trim(),seconds:Math.round(s.seconds*10)/10,type:s.type,movement:s.movement,visual:s.visual,dialogue:s.dialogue,notes:'机位参考：'+cameraAngles[s.cameraIndex]+'。\n'+s.notes}
 })
 const cat=directorCategory(f.category)!,briefSources='角色/主体：'+f.subject+'\n场景：'+f.scene+'\n'+cat.detailLabel+'：'+f.detail+'\n素材与授权：'+f.sources
 const project=projectFromBrief({type:'video',title:f.title,audience:f.audience,goal:f.goal,deliverable:cat.label+'；本机剧本与 '+shots.length+' 镜，计划 '+totalSeconds(shots)+' 秒；静音分镜样片另行预览。',sources:briefSources})
 const doc:Storyboard={kind:'storyboard',schema:1,shots,versions:[],directorScript:f.script}
 if(!storyboardDocumentFits(doc))throw Error('本机项目资料超过容量限制')
 return {...project,document:doc as unknown as Record<string,unknown>}
}

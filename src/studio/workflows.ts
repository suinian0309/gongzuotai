import {normalizeProjectHistory,projectCheckpointBytes,workspaceHistoryBytes,type ProjectCheckpoint} from './projectHistory'
export type ProjectKind = 1|2|3
export type ProjectStatus = 'todo'|'done'
export type ProjectStage = {id:string;title:string;kind:ProjectKind;prompt:string;status:ProjectStatus;workIds:string[]}
export type StudioProject = {id:string;title:string;type:string;createdAt:number;updatedAt:number;stages:ProjectStage[];document?:Record<string,unknown>;checkpoints?:ProjectCheckpoint[]}
type StagePreset = Omit<ProjectStage,'status'|'workIds'>
export type WorkflowTemplate = {type:string;title:string;description:string;stages:readonly StagePreset[]}
const s=(id:string,title:string,kind:ProjectKind,prompt:string):StagePreset=>({id,title,kind,prompt})
export const workflowTemplates:readonly WorkflowTemplate[]=[
  {type:'gzh',title:'公众号工坊',description:'选题、长文撰写、封面配图、排版准备和发布检查。',stages:[
    s('topic','选题与受众',3,'整理文章主题、目标读者、价值主张、真实资料和来源。列出3个选题备选；不要虚构事实。'),
    s('outline','文章大纲',3,'按读者目标设计标题、引子、分节大纲、观点和行动建议。区分事实与判断。'),
    s('article','长文创作',3,'依据已确认的大纲写公众号文章。保留资料引用、明确小标题和段落层次。'),
    s('cover','文章封面',1,'依据文章主题生成横版封面。保持标题区域清晰、主题准确，不虚构品牌标识。'),
    s('illustration','正文配图',1,'根据文章具体段落生成一张风格一致的插图，避免图片中自带大段文字。'),
    s('review','排版与发布前检查',3,'输出可复制的排版结构，检查事实、版权、敏感信息、错别字、标题与正文一致性。不要实际发布。'),
  ]},
  {type:'graphic',title:'多页图文工坊',description:'把主题组织成多页图文、逐页视觉和发布文案。',stages:[
    s('brief','主题与传播目标',3,'明确图文主题、受众、平台、目标页数、视觉风格与信息层级。'),
    s('storyboard','逐页分镜与文案',3,'规划封面、正文逐页标题、主信息、构图、结尾页和可核验素材来源。'),
    s('cover','封面图',1,'生成图文系列封面，保留干净标题区域，符合既定视觉风格。'),
    s('page','正文页面图',1,'根据选定分镜生成正文单页图；保持版式、色彩、人物一致。'),
    s('caption','发布文案与检查',3,'输出图文配套标题、正文、标签和校对清单，列出仍需手工排版的内容。'),
  ]},
  {type:'ecom',title:'电商带货工坊',description:'商品资料、卖点、商品视觉、短视频脚本及合规预检。',stages:[
    s('product','商品档案',3,'整理实际商品资料：名称、规格、价格、卖点、目标人群、应用场景、资料来源和禁用表述。未知字段标记待确认。'),
    s('selling','卖点与营销框架',3,'根据已核实资料提炼3至5个卖点，并设计商品详情页结构。避免无法证明的极限和效果承诺。'),
    s('hero','主图与详情视觉',1,'依据真实商品参考图制作电商主图或详情页视觉，保持商品外观及特征一致。'),
    s('scene','场景与卖点配图',1,'生成一张商品使用场景图，真实呈现应用环境、材质及比例。'),
    s('script','三版带货脚本',3,'根据商品事实，输出三种不同叙事方向的带货脚本与镜头表，避免违规承诺。'),
    s('video','商品短视频',2,'按照确认的商品短视频脚本生成一个镜头。保持商品一致，动作自然。'),
    s('compliance','合规与交付检查',3,'逐条检查广告措辞、素材来源、品牌授权、价格与商品信息一致性；列出需要人工确认的事项。'),
  ]},
  {type:'comic',title:'手绘漫画工坊',description:'故事、角色设定、分格、画面与配套发布文案。',stages:[
    s('story','故事与主题',3,'依据创作主题生成原创短漫画情节，控制人物数量与叙事节奏。'),
    s('characters','人物设定与台词',3,'建立角色性格、外观、服装、色彩、关系和对话语气；不使用未授权角色肖像。'),
    s('panels','分格分镜',3,'逐格规划画面、机位、人物动作、表情与对白。确保故事连贯、文字简练。'),
    s('reference','角色设计参考图',1,'按照已确认角色设定创作人物参考图，统一比例、配色与风格。'),
    s('panel','漫画单格或页面',1,'根据选定分格与可用角色参考图创作漫画页面，保持画风一致。'),
    s('copy','漫画发布文案',3,'输出作品介绍、标题、对白校对、连贯性和版权检查清单；不自动发布。'),
  ]},
  {type:'storybook',title:'专属童话书',description:'受众、原创童话、角色、逐页故事和插画。',stages:[
    s('character','角色与读者设定',3,'确定年龄段、主题、主角外貌、性格、场景与教育目标，避免成人或不适龄内容。'),
    s('story','原创童话正文',3,'写一篇适龄原创童话，情节积极、语言简明，人物和价值主题前后一致。'),
    s('pages','逐页分镜与文字',3,'拆分为封面、内页和封底，逐页给出适龄文字、插画内容、人物动作及连续性要求。'),
    s('design','统一角色立绘',1,'按照角色设定生成原创角色立绘参考，保持后续插画可延续的外貌和配色。'),
    s('illustration','封面与内页插画',1,'依据选定页面分镜和角色参考生成一张插画，保持角色、场景和画面风格一致。'),
    s('review','成书前校对',3,'检查适龄性、文字与画面的一致、角色连续性、内容安全和版权。列出封面、页码、顺序等成书待办。'),
  ]},
  {type:'video',title:'AI 视频工坊',description:'从研究到交付的镜头级项目；合成与渲染能力另行接入。',stages:[
    s('research','研究与素材核实',3,'收集主题事实、受众、现有素材及来源。给出知识点、内容边界和待核验项。'),
    s('proposal','视频创意方案',3,'设计视频主题、叙事结构、目标时长、镜头风格与配色；给出清晰的交付规格。'),
    s('script','脚本与旁白',3,'按时间段写视频脚本、旁白和屏幕文案；标明素材与字幕需求。'),
    s('shots','分镜与镜头表',3,'把脚本拆成镜头，列出每镜头时长、构图、动作、运镜、过渡和所需素材。'),
    s('keyframe','静态关键帧',1,'根据选定分镜生成一张视频关键帧，强调主角、地点、灯光和连续性。'),
    s('clip','视频镜头生成',2,'参照关键帧和镜头表生成一个短视频镜头；符合既定画面比例、动作、运镜。'),
    s('delivery','剪辑清单与交付审查',3,'整理镜头顺序、字幕、配音、音效、版权、输出规格和质量检查；不声称已合成视频。'),
  ]},
  {type:'muse',title:'Muse 创作工坊',description:'参考图、图像构想、动态镜头和作品整理；使用已连接的兼容模型。',stages:[
    s('brief','视觉创意',3,'明确构想、主体、场景、画面比例、风格、色彩与创作用途，给出可执行提示词。'),
    s('image','文生图或图像编辑',1,'依据视觉构想生成图像，或者上传已获授权的参考图后保持主体一致地编辑。'),
    s('videoPrompt','动态分镜提示词',3,'将已有图像构想转成动作、镜头运动、时长与连续性的动态分镜说明。'),
    s('video','视频镜头',2,'依据已确认的动态提示词生成短视频镜头。具体图生视频能力由所选模型决定。'),
    s('review','作品整理与审查',3,'核对画面一致性、素材授权、交付要求和可改进之处。'),
  ]},
]
export const maxProjects=100
export const maxProjectTitle=120
export const maxStagePrompt=32768
const safeId=(value:unknown):value is string=>typeof value==='string'&&/^[a-zA-Z0-9_-]{1,160}$/.test(value)
const safeTime=(value:unknown):value is number=>typeof value==='number'&&Number.isFinite(value)&&value>=0
const stageKinds=new Set<number>([1,2,3])
const stageStatus=(value:unknown):value is ProjectStatus=>value==='todo'||value==='done'
function workIDs(value:unknown):string[] {
  return Array.isArray(value)?Array.from(new Set(value.filter(safeId))).slice(0,100):[]
}
const cleanTitle=(value:unknown)=>typeof value==='string'?value.trim().slice(0,maxProjectTitle):''
const cleanPrompt=(value:unknown,max=maxStagePrompt)=>typeof value==='string'?value.slice(0,max):''
export const maxProjectDocumentBytes=80*1024*1024
export function normalizeProjectDocument(value:unknown):Record<string,unknown>|undefined {
  if(!value||typeof value!=='object'||Array.isArray(value))return undefined
  try{
    const raw=JSON.stringify(value)
    if(!raw||raw.length>maxProjectDocumentBytes)return undefined
    return JSON.parse(raw) as Record<string,unknown>
  }catch{return undefined}
}
export function updateProjectDocument(project:StudioProject,value:unknown):StudioProject {
  const document=normalizeProjectDocument(value)
  return document?{...project,document,updatedAt:Math.max(Date.now(),project.createdAt,project.updatedAt)}:project
}
export function createStudioProject(type:string,title:string):StudioProject {
  const template=workflowTemplates.find(t=>t.type===type)
  if(!template)throw Error('未知工坊类型')
  const name=cleanTitle(title)
  if(!name)throw Error('请输入项目名称')
  const now=Date.now()
  // randomUUID works in secure webviews and file-origin Electron. This ID never contains an API key.
  const id=globalThis.crypto?.randomUUID?.()??'p-'+Date.now()+'-'+Math.random().toString(36).slice(2)
  return {id,title:name,type:template.type,createdAt:now,updatedAt:now,stages:template.stages.map(stage=>({...stage,status:'todo',workIds:[]}))}
}
export function normalizeProjects(value:unknown):StudioProject[] {
  if(!Array.isArray(value))return []
  const result:StudioProject[]=[],ids=new Set<string>();let totalHistory=0
  for(const raw of value){
    if(!raw||typeof raw!=='object')continue
    const p=raw as Partial<StudioProject>
    const template=workflowTemplates.find(t=>t.type===p.type)
    const title=cleanTitle(p.title)
    if(!template||!title||!safeId(p.id)||ids.has(p.id)||!safeTime(p.createdAt)||!safeTime(p.updatedAt)||!Array.isArray(p.stages))continue
    // Match stages by template IDs, not untrusted labels or operation kind.
    const stages:ProjectStage[]=template.stages.map(defaults=>{
      const source=p.stages!.find(st=>st&&typeof st==='object'&&st.id===defaults.id&&stageKinds.has(st.kind)&&st.kind===defaults.kind)
      return {...defaults,prompt:typeof source?.prompt==='string'?cleanPrompt(source.prompt):defaults.prompt,status:stageStatus(source?.status)?source.status:'todo',workIds:workIDs(source?.workIds)}
    })
    ids.add(p.id)
    const document=normalizeProjectDocument(p.document)
    let checkpoints=normalizeProjectHistory(p.checkpoints,stages)
    const historyBytes=projectCheckpointBytes(checkpoints)
    if(checkpoints.length){if(totalHistory+historyBytes>workspaceHistoryBytes)checkpoints=[];else totalHistory+=historyBytes}
    result.push({id:p.id,title,type:template.type,createdAt:p.createdAt,updatedAt:Math.max(p.updatedAt,p.createdAt),stages,...(document?{document}:{}),...(checkpoints.length?{checkpoints}:{})})
    if(result.length===maxProjects)break
  }
  return result
}
export function updateProjectStage(project:StudioProject,stageId:string,patch:Partial<Pick<ProjectStage,'prompt'|'status'|'workIds'>>):StudioProject {
  const target=project.stages.find(stage=>stage.id===stageId)
  if(!target)return project
  const stage:ProjectStage={...target,prompt:typeof patch.prompt==='string'?cleanPrompt(patch.prompt):target.prompt,
    status:stageStatus(patch.status)?patch.status:target.status,
    workIds:patch.workIds===undefined?target.workIds:workIDs(patch.workIds)}
  return {...project,updatedAt:Math.max(Date.now(),project.createdAt,project.updatedAt),stages:project.stages.map(item=>item.id===stageId?stage:item)}
}

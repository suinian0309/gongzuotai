import {createStudioProject,workflowTemplates,maxProjectTitle,type StudioProject} from './workflows'

export type CreativeBrief={type:string;title:string;audience:string;goal:string;deliverable:string;sources:string}
export const emptyBrief:CreativeBrief={type:'video',title:'',audience:'',goal:'',deliverable:'',sources:''}
export const briefLimits={title:maxProjectTitle,audience:180,goal:600,deliverable:450,sources:1600} as const
export const briefExamples:Readonly<Record<string,Partial<CreativeBrief>>>={
  video:{title:'产品演示短片',audience:'首次接触产品的客户',goal:'解释一个使用场景和一个能核实的收益',deliverable:'30 秒竖屏；交付分镜、字幕和封面'},
  gzh:{title:'产品实操指南',audience:'刚接手操作的新同事',goal:'读完能独立完成一次操作',deliverable:'图文教程、步骤截图和发布前校对清单'},
  graphic:{title:'从问题到解决方案',audience:'想快速理解流程的读者',goal:'用连续图文解释一个实际问题',deliverable:'封面 + 4 页图文 + 结尾检查清单'},
}
function clean(raw:CreativeBrief):CreativeBrief{
  const out={...emptyBrief,type:raw.type}
  if(!workflowTemplates.some(x=>x.type===raw.type))throw Error('请选择一个有效工坊')
  for(const key of Object.keys(briefLimits) as (keyof typeof briefLimits)[]){
    const v=(raw[key]||'').trim()
    if(v.length>briefLimits[key])throw Error('简报内容超出长度限制')
    out[key]=v
  }
  if(!out.title||!out.audience||!out.goal)throw Error('请填写项目名称、目标受众和创作目标')
  return out
}
export function formatBrief(raw:CreativeBrief):string{
  const b=clean(raw)
  return ['创作简报：'+b.title,'受众：'+b.audience,'目标：'+b.goal,'交付要求：'+(b.deliverable||'待确认'),'资料与授权说明：'+(b.sources||'未提供，请勿将未经核实的素材作为事实使用')].join('\n')
}
export function projectFromBrief(raw:CreativeBrief):StudioProject{
  const b=clean(raw),summary=formatBrief(b),p=createStudioProject(b.type,b.title)
  return {...p,stages:p.stages.map(s=>({...s,prompt:s.prompt+'\n\n'+summary}))}
}

import {starterCatalog} from '../../../studio/starter-catalog'
type Category='策划与营销'|'镜头与人物'|'电商与产品'|'交付与校对'|'画面与插画'
export type SkillCard={id:string;title:string;category:Category;body:string;target:'text'|'image';source:'Studio 原创'}
const categoryMap:Record<string,Category>={'创作策划':'策划与营销','分镜制作':'镜头与人物','编辑校对':'交付与校对','产品写作':'电商与产品','视觉设计':'画面与插画','说明插画':'画面与插画','产品视觉':'电商与产品','连续画面':'镜头与人物'}
const author=(id:string,title:string,category:Category,body:string):SkillCard=>({id,title,category,body,target:'text',source:'Studio 原创'})
export const skillCards:SkillCard[]=[
 ...Object.entries(starterCatalog).flatMap(([kind,entries])=>entries.map(e=>({id:e.id,title:e.title,category:categoryMap[e.category],body:e.prompts[0],target:kind==='prompts'?'text' as const:'image' as const,source:'Studio 原创' as const}))),
 author('studio-char','原创角色表','镜头与人物','为原创故事《{{故事名}}》的{{角色}}编一张连续性表。分开已确认设定与可选设定；列服装、动作习惯、说话方式和跨镜头应保持的细节。不要模仿现实人物的声音或肖像。'),
 author('studio-shop','从产品事实到卖点','电商与产品','面向{{目标人群}}，把这些已确认的事实「{{产品事实}}」整理成一张卖点卡。每个卖点对应一个可演示场景；功效和比较缺证据时只列待核实，不写承诺。'),
 author('studio-locale','本地活动短片简报','策划与营销','为{{活动}}拟一份{{受众}}可理解的三镜头拍摄简报，逐镜写画面、字幕与必要授权。时间、地点、名额如未提供请留待确认。'),
 author('studio-hand','多规格交付说明','交付与校对','从{{已有素材}}出发，为{{交付渠道}}列交付清单：目标画幅、字幕、封面、静音版、无障碍替代说明与素材权利单。据实列待确认项，不猜测规格。')
]
export const skillFields=(body:string)=>Array.from(new Set(Array.from(body.matchAll(/\{\{([^{}]{1,20})\}\}/g),m=>m[1])))
export function fillSkill(c:SkillCard,input:Record<string,string>){
 const fields=skillFields(c.body),missing=fields.filter(k=>!input[k]?.trim()),tooLong=fields.some(k=>(input[k]||'').length>420)
 const text=c.body.replace(/\{\{([^{}]{1,20})\}\}/g,(token,k)=>input[k]?.trim()||token)
 return {text,missing,valid:!missing.length&&!tooLong&&text.length<=2500}
}
export function filterSkills(keyword:string,category:string){const q=keyword.trim().toLocaleLowerCase();return skillCards.filter(c=>(category==='全部'||c.category===category)&&[c.title,c.category,c.body].some(p=>p.toLocaleLowerCase().includes(q)))}

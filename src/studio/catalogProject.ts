import type {CatalogDraft} from './CatalogPanel'
import {modelKind} from './workspace'
import {createStudioProject} from './workflows'
// A read-only catalog selection is a creative brief, never an API key, live quote or order.
export function projectForCatalog(choice:CatalogDraft){
 if(choice.source!=='oauth-catalog'||!Number.isSafeInteger(choice.groupId)||choice.groupId<=0||typeof choice.model!=='string'||!choice.model.trim()||choice.model.length>150||/[\x00-\x1f]/.test(choice.model))throw Error('目录选择无效，请重新读取分组和模型')
 if(choice.seconds!==undefined&&(!Number.isSafeInteger(choice.seconds)||choice.seconds<1||choice.seconds>86400))throw Error('时长无效，请重新选择')
 const k=choice.seconds!==undefined?'video':modelKind(choice.model),type=k==='video'?'video':k==='image'?'muse':'gzh'
 const p=createStudioProject(type,'目录草稿 · '+choice.model)
 const details=['已选目录模型：'+choice.model,'授权分组：'+choice.groupId,choice.seconds===undefined?'':'目标时长：'+choice.seconds+' 秒',choice.resolution?'目标分辨率：'+choice.resolution.slice(0,50):'','这是一份本机创作草稿，不是订单或锁价。正式提交前须重新确认授权组、模型能力与报价。'].filter(Boolean).join('\n')
 return {...p,stages:p.stages.map(s=>({...s,prompt:s.prompt+'\n\n'+details}))}
}

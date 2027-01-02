import type {WebCatalogGroups,WebMediaSpec,WebMediaQuote} from './webCatalogClient'

/**
 * Design boundary at Sub2API candidate 1617393, not a remotely configurable
 * substitute for the site's creation gate. This module cannot authorize, create,
 * allocate IDs, charge, persist, transmit or recover media. The real Web gateway
 * is not registered, and the server's release-readiness flag remains false.
 */
export const mediaCreationBlocked=true as const
export const checkedMediaCandidate={model:'doubao-seedance-2.0-fast',seconds:15,resolution:'720p',maxPromptBytes:8192,maxBodyBytes:32768} as const
export type MediaPreflightContext={environment?:'b-test'|'production';groups?:WebCatalogGroups;groupId?:number;modelId:string;models:readonly string[];spec?:WebMediaSpec;seconds:string;quote?:WebMediaQuote}
export type MediaCheck={key:'directory'|'group'|'candidate'|'spec'|'quote'|'prompt'|'references';state:'checked'|'missing'|'blocked';message:string}
type PreflightInput={context:MediaPreflightContext;prompt:string;referenceCount:number;pendingPrefill:boolean;now:number}
const utf8bytes=(s:string)=>new TextEncoder().encode(s).byteLength
const closed=(value:unknown)=>!!value&&typeof value==='object'&&'mediaInvoke' in value&&value.mediaInvoke===false&&'submissionAuthorized' in value&&value.submissionAuthorized===false
const check=(key:MediaCheck['key'],state:MediaCheck['state'],message:string):MediaCheck=>({key,state,message})

export function inspectMediaPreflight({context:c,prompt,referenceCount,pendingPrefill,now}:PreflightInput){
 const {groups,groupId,modelId,models,spec,seconds,quote,environment}=c
 const out:MediaCheck[]=[]
 const knownEnv=environment==='b-test'||environment==='production'
 const directoryOk=knownEnv&&closed(groups)&&groups?.mediaRead===true&&groups?.mediaQuote===true&&groups?.mediaTasks===true
 out.push(!groups?check('directory','missing','尚未取得本人授权的目录。'):!directoryOk?check('directory','blocked','未确认同一环境下的目录、规格、报价及已有任务核对权限；创建仍关闭。'):check('directory','checked','已读取同一环境的只读规格、报价及已有任务核对权限；不是生成授权。'))
 const group=groups?.groups.find(g=>g.groupId===groupId)
 const groupOk=directoryOk&&!!group&&group.billingMode==='wallet'&&group.protocol==='openai_responses'&&models.includes(modelId)
 out.push(!group||!modelId?check('group','missing','请选择当前目录中的实际分组和模型。'):groupOk?check('group','checked','当前分组的公开目录为钱包方式、OpenAI 协议，并包含已选模型；实际站点路由与余额仍须服务器判断。'):check('group','blocked','当前目录不能核对为候选所需分组、账务方式和实际模型；不会另找组。'))
 const modelOk=modelId===checkedMediaCandidate.model
 out.push(!modelId?check('candidate','missing','先选择实际模型。'):modelOk?check('candidate','checked','模型 ID 与当前受限服务端候选一致。'):check('candidate','blocked','此模型不属于 1617393 中唯一的受限创建候选，目录可读不代表可生成。'))
 const specOk=groupOk&&modelOk&&closed(spec)&&spec?.pricingUnit==='per_clip'&&spec?.mediaType==='video'&&spec.groupId===groupId&&spec.modelId===modelId&&spec.minSeconds===15&&spec.maxSeconds===15&&spec.stepSeconds===1&&spec.resolution==='720p'&&seconds==='15'
 out.push(!spec?check('spec','missing','请主动读取所选模型的规格。'):specOk?check('spec','checked','当前只读规格与固定 15 秒、720p 按条候选一致；编辑时长另算。'):check('spec','blocked','当前组、模型或规格不符合固定 15 秒 / 720p 按条候选；不会自动改参数。'))
 const timestamp=quote?Date.parse(quote.quotedAt):NaN
 const quoteOk=specOk&&closed(quote)&&quote?.groupId===groupId&&quote?.modelId===modelId&&quote?.seconds===15&&quote?.resolution==='720p'&&quote?.currency==='USD'&&quote?.pricingUnit==='per_clip'&&quote?.snapshotOnly===true&&quote?.requiresConfirmation===true&&typeof quote?.amount==='string'&&/^(?:0|[1-9]\d{0,14})\.\d{8}$/.test(quote.amount)&&quote.amount!=='0.00000000'&&Number.isFinite(timestamp)&&Number.isFinite(now)&&timestamp>now-120000&&timestamp<=now+60000
 out.push(!quote?check('quote','missing','没有针对当前组与规格的售价快照。请主动查询，不猜测费用。'):quoteOk?check('quote','checked','存在当前组与规格的八位精度 USD 售价快照。仅供核对，不是锁价或已支付。'):check('quote','blocked','售价快照过期、格式不符或绑定不一致；不要复用旧价格。'))
 const bytes=utf8bytes(prompt)
 // Local byte sizing only. No body or user text is retained or returned.
 const bodyBytes=utf8bytes(JSON.stringify({model:checkedMediaCandidate.model,prompt,seconds:15,resolution:'720p'}))
 const promptOk=!pendingPrefill&&!!prompt.trim()&&bytes<=checkedMediaCandidate.maxPromptBytes&&bodyBytes<=checkedMediaCandidate.maxBodyBytes
 out.push(pendingPrefill?check('prompt','blocked','先处理外部草稿替换冲突。'):!prompt.trim()?check('prompt','missing','需要非空的自有创作提示词。'):promptOk?check('prompt','checked','当前纯文本长度符合受限候选的字节上限。'):check('prompt','blocked','超过受限候选的 8192 字节提示词或 32768 字节正文上限，不会截断或提交。'))
 const refsOk=referenceCount===0&&!/@素材\d|https?:\/\/|(?:data:(?:image|video|audio)\/)|blob:/i.test(prompt)
 out.push(refsOk?check('references','checked','未发现本机素材编号、已绑定素材或媒体外链。仅为保守的本机预检。'):check('references','blocked','本候选仅允许文字创作，不会附带素材或读取外链。请另行保留原素材，改为纯文字描述后核对。'))
 return {checks:out,promptBytes:bytes,bodyBytes,prerequisitesChecked:out.every(x=>x.state==='checked'),submissionAuthorized:false as const,operationCreated:false as const}
}

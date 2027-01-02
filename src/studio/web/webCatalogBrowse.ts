import type {WebCatalogGroups,WebMediaQuote,WebMediaSpec} from './webCatalogClient'
import type {WebModel} from './webCreatorModel'

export type LoadedModelGroup={groupId:number;models:string[]}
export type ReadSpec={groupId:number;modelId:string;value:WebMediaSpec;observedAt:string}
export type ReadQuote={groupId:number;modelId:string;value:WebMediaQuote}
export type CatalogBrowse={loaded:LoadedModelGroup[];specs:ReadSpec[];quotes:ReadQuote[]}
export const emptyBrowse=():CatalogBrowse=>({loaded:[],specs:[],quotes:[]})
export const rowId=(groupId:number,model:string)=>'g'+groupId+':'+model
export const quoteTtlMs=120_000
export function browseGroup(b:CatalogBrowse,id:number){return b.loaded.find(g=>g.groupId===id)}
export function browseRow(b:CatalogBrowse,id:string):{groupId:number;modelId:string}|undefined{
 for(const g of b.loaded){const modelId=g.models.find(m=>rowId(g.groupId,m)===id);if(modelId!==undefined)return {groupId:g.groupId,modelId}}
}
export function getReadSpec(b:CatalogBrowse,g:number,m:string){return b.specs.find(s=>s.groupId===g&&s.modelId===m)}
export function quoteFresh(q:WebMediaQuote,now:number){const t=Date.parse(q.quotedAt);return Number.isFinite(t)&&t>now-quoteTtlMs&&t<=now+60_000}
export function getReadQuote(b:CatalogBrowse,g:number,m:string,now:number){return b.quotes.find(s=>s.groupId===g&&s.modelId===m&&quoteFresh(s.value,now))}
export function rememberGroup(b:CatalogBrowse,g:number,models:string[]):CatalogBrowse{
 // Explicit re-read replaces the old group's list and removes stale items.
 return {...b,loaded:[...b.loaded.filter(x=>x.groupId!==g),{groupId:g,models:[...models]}],
  specs:b.specs.filter(x=>x.groupId!==g||models.includes(x.modelId)),quotes:b.quotes.filter(x=>x.groupId!==g||models.includes(x.modelId))}
}
export function rememberSpec(b:CatalogBrowse,s:WebMediaSpec,observedAt:string):CatalogBrowse{
 return {...b,specs:[...b.specs.filter(x=>x.groupId!==s.groupId||x.modelId!==s.modelId),{groupId:s.groupId,modelId:s.modelId,value:s,observedAt}],
   // A newly read spec may differ. A previous quote is no longer presented as comparable.
   quotes:b.quotes.filter(x=>x.groupId!==s.groupId||x.modelId!==s.modelId)}
}
export function rememberQuote(b:CatalogBrowse,q:WebMediaQuote,now:number):CatalogBrowse{
 if(!quoteFresh(q,now))return b
 return {...b,quotes:[...b.quotes.filter(x=>quoteFresh(x.value,now)&&(x.groupId!==q.groupId||x.modelId!==q.modelId)),{groupId:q.groupId,modelId:q.modelId,value:q}]}
}
export function pruneQuotes(b:CatalogBrowse,now:number):CatalogBrowse{
 const quotes=b.quotes.filter(s=>quoteFresh(s.value,now));return quotes.length===b.quotes.length?b:{...b,quotes}
}
export function browseRows(b:CatalogBrowse,groups:WebCatalogGroups|undefined,now:number):WebModel[]{
 if(!groups)return []
 return b.loaded.flatMap(g=>{
  const group=groups.groups.find(x=>x.groupId===g.groupId);if(!group)return []
  return g.models.map(modelId=>{
   const read=getReadSpec(b,g.groupId,modelId),s=read?.value,q=getReadQuote(b,g.groupId,modelId,now)?.value
   const quote=q&&s&&q.resolution===s.resolution&&q.seconds>=s.minSeconds&&q.seconds<=s.maxSeconds&&(q.seconds-s.minSeconds)%s.stepSeconds===0?q:undefined
   return {id:rowId(g.groupId,modelId),modelId,label:modelId,groupId:g.groupId,vendor:group.name,kind:s?'video' as const:'unknown' as const,
    description:s?'当前分组实读视频规格，未开放正式生成':'当前分组可见；类型及能力尚待核实',ratios:[],durations:s&&s.minSeconds===s.maxSeconds?[s.minSeconds]:[],resolutions:s?[s.resolution]:[],
    ...(s?{durationRange:{min:s.minSeconds,max:s.maxSeconds,step:s.stepSeconds},specObservedAt:read?.observedAt}:{}),
    ...(quote?{observedQuote:{amount:quote.amount,currency:quote.currency,seconds:quote.seconds,resolution:quote.resolution,quotedAt:quote.quotedAt}}:{}),evidence:'gateway' as const,invokable:false}
  })
 })
}

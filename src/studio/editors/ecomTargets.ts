import { type StudioProject, updateProjectDocument } from '../workflows'
import { validBatchReference } from '../batchQueue'
import { ecomVariantKinds, ecomId, isEcomVariantImage, maxEcomVariantChars, loadEcomDocument, type EcomCatalogItem, type EcomVariantKind } from './ecomModel'

export type EcomTarget={slotId:string;slotKind:'ecom-variant';prompt:string;label:string;reference?:string;fingerprint:string}
export const ecomVariantLabels:Record<EcomVariantKind,string>={hero:'标准主图',detail:'细节特写',scene:'使用场景',feature:'卖点视觉',cover:'宣传封面'}
const directions:Record<EcomVariantKind,string>={
 hero:'以干净背景呈现商品标准主图，商品主体清楚，构图适合商品列表。不要附加虚构品牌文字。',
 detail:'生成商品材质与结构的真实细节视角，不虚构未提供的部件、材质或规格。',
 scene:'把商品置于符合已知用途的自然使用场景，保持商品真实比例。未知用途时以中性陈列环境表现。',
 feature:'呈现已确认卖点对应的视觉构图，避免自动生成性能数据、认证标志或夸张对比，不在图内杜撰文字。',
 cover:'生成便于后期排版宣传文案的视觉封面，留出整洁文字空间，本图不虚构价格和促销活动。'
}
function variantFingerprint(p:EcomCatalogItem,kind:EcomVariantKind){
 const slot=p.variants[kind]
 const {variants,...identity}=p
 // Dual, independent synchronous hashes over exact stable fields; don't persist image bytes in the queue fingerprint.
 const value=JSON.stringify([identity,kind,slot?.revision??'',slot?.source??''])
 let a=2166136261,b=0x9e3779b9
 for(let i=0;i<value.length;i++){const c=value.charCodeAt(i);a=Math.imul(a^c,16777619);b=Math.imul(b^(c+i),1597334677)}
 return 'v1-'+value.length+'-'+(a>>>0).toString(16)+'-'+(b>>>0).toString(16)
}
export function targetsForEcomProduct(p:EcomCatalogItem):EcomTarget[]{
 // Keep unnamed or ungrounded items out of the queue rather than inventing a product.
 if(!p.name.trim())return []
 const facts=[['商品名称',p.name],['商品分类',p.category],['SKU',p.sku],['已确认卖点',p.sellingPoints],['规格',p.specs]].filter(([,v])=>v.trim()).map(([k,v])=>k+'：'+v.trim().slice(0,1800))
 return ecomVariantKinds.map(kind=>({
  slotId:p.id+'::'+kind,
  slotKind:'ecom-variant',
  label:p.name.slice(0,80)+' · '+ecomVariantLabels[kind],
  prompt:['商品套图 · '+ecomVariantLabels[kind],...facts,directions[kind],
    validBatchReference(p.photo)?'以上传商品参考照片为准，保持真实形状、材质与品牌外观。':'未附商品照片，仅能按用户已填写资料创作草图；不补造外观细节或未知事实。',
    '仅使用已填写事实；禁止添加未经核实的功能承诺、认证、销量、评价与折扣。'].join('\n'),
  ...(validBatchReference(p.photo)?{reference:p.photo}:{}),
  fingerprint:variantFingerprint(p,kind)
 }))
}
export function listEcomTargets(project:StudioProject):EcomTarget[]{
 if(project.type!=='ecom'||!project.document)return []
 return loadEcomDocument(project.document).products.flatMap(targetsForEcomProduct)
}
export function applyEcomResult(project:StudioProject,target:{slotId:string;slotKind:string;fingerprint:string},source:string):StudioProject{
 if(project.type!=='ecom'||!project.document||target.slotKind!=='ecom-variant'||!isEcomVariantImage(source))return project
 const doc=loadEcomDocument(project.document)
 let found:{id:string;kind:EcomVariantKind}|undefined
 for(const p of doc.products)for(const kind of ecomVariantKinds)if(p.id+'::'+kind===target.slotId&&variantFingerprint(p,kind)===target.fingerprint)found={id:p.id,kind}
 if(!found)return project
 const {id,kind}=found
 const used=doc.products.reduce((sum,p)=>sum+ecomVariantKinds.reduce((s,k)=>s+(p.id===id&&k===kind?0:p.variants[k]?.source.length??0),0),0)
 if(used+source.length>maxEcomVariantChars)return project
 const products=doc.products.map(p=>p.id===id?{...p,variants:{...p.variants,[kind]:{source,revision:ecomId()}}}:p)
 return updateProjectDocument(project,{...doc,products})
}

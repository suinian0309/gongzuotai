import {validBatchReference} from '../batchQueue'
// Original local compositor is MIT licensed (repository LICENSE); this editor's model
// is an independent portable layer/manifest implementation.
export type EcomMode = 'free' | 'selling_point' | 'promo_poster' | 'video_cover' | 'detail_slice'
export type EcomLayer = { id: string; kind:'text'|'rect'|'image'; x:number; y:number; w:number; h:number; color:string; text:string; fontSize:number; opacity:number }
export const ecomVariantKinds=['hero','detail','scene','feature','cover'] as const
export type EcomVariantKind=typeof ecomVariantKinds[number]
export type EcomVariant={source:string;revision:string}
export type EcomVariants=Partial<Record<EcomVariantKind,EcomVariant>>
export const maxEcomVariantChars=32_000_000
export const isEcomVariantImage=(value:unknown):value is string=>validBatchReference(value)
export type EcomCatalogItem = { id:string; name:string; sku:string; category:string; sellingPoints:string; price:string; originPrice:string; badge:string; headline:string; subline:string; specs:string; photo:string; variants:EcomVariants }
export type EcomDocument = { products:EcomCatalogItem[]; productId:string; mode:EcomMode; width:number; height:number; background:string; layers:EcomLayer[]; callouts:{x:number;y:number;label:string}[] }
export const ecomId=()=>globalThis.crypto?.randomUUID?.()??Math.random().toString(36).slice(2)
export const newProduct=():EcomCatalogItem=>({id:ecomId(),name:'',sku:'',category:'',sellingPoints:'',price:'',originPrice:'',badge:'新品上市',headline:'',subline:'',specs:'',photo:'',variants:{}})
export const makeLayer=(kind:EcomLayer['kind']):EcomLayer=>({id:ecomId(),kind,x:10,y:12,w:80,h:18,color:kind==='rect'?'#e7ba86':'#ffffff',text:kind==='text'?'输入宣传文案':'',fontSize:56,opacity:1})
export const newEcomDocument=():EcomDocument=>{const p=newProduct(); const image={...makeLayer('image'),x:10,y:20,w:80,h:55};return {products:[p],productId:p.id,mode:'free',width:1080,height:1350,background:'#262e3a',layers:[image,{...makeLayer('text'),y:4,text:'新品精选',fontSize:72},{...makeLayer('rect'),y:79,h:12},{...makeLayer('text'),y:80,h:10,text:'输入宣传文案',color:'#18222a'}],callouts:[{x:.35,y:.35,label:'核心卖点'},{x:.65,y:.7,label:'品质细节'}]}}
export const isLocalPhoto=(value:unknown):value is string=>typeof value==='string'&&/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(value)&&value.length<=3_000_000
const num=(value:unknown,fallback:number,low:number,high:number)=>typeof value==='number'&&Number.isFinite(value)?Math.min(high,Math.max(low,value)):fallback
const str=(value:unknown,fallback='')=>typeof value==='string'?value:fallback
const color=(value:unknown,fallback:string)=>typeof value==='string'&&/^#[\da-f]{6}$/i.test(value)?value:fallback
const record=(value:unknown):Record<string,unknown>=>value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:{}
export function loadEcomDocument(raw:Record<string,unknown>|undefined):EcomDocument{
 let variantChars=0
 const productIds=new Set<string>()
 const safeProductId=(value:unknown)=>{let id=typeof value==='string'&&/^[A-Za-z0-9_-]{1,140}$/.test(value)?value:ecomId();if(productIds.has(id))id=ecomId();productIds.add(id);return id}
 const variantsOf=(value:unknown):EcomVariants=>{
  const raw=record(value), result:EcomVariants={}
  for(const kind of ecomVariantKinds){
   const slot=record(raw[kind]), revision=typeof slot.revision==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(slot.revision)?slot.revision:''
   if(!revision)continue
   if(slot.source===''||isEcomVariantImage(slot.source)&&variantChars+slot.source.length<=maxEcomVariantChars){
    const source=slot.source as string;variantChars+=source.length;result[kind]={source,revision}
   }
  }
  return result
 }
 const base=newEcomDocument(); if(!raw)return base
 const products=Array.isArray(raw.products)?raw.products.slice(0,30).map(v=>{const p=record(v);return {id:safeProductId(p.id),name:str(p.name),sku:str(p.sku),category:str(p.category),sellingPoints:str(p.sellingPoints),price:str(p.price),originPrice:str(p.originPrice),badge:str(p.badge),headline:str(p.headline),subline:str(p.subline),specs:str(p.specs),photo:isLocalPhoto(p.photo)?p.photo:'',variants:variantsOf(p.variants)}}):base.products
 if(!products.length)products.push(newProduct())
 const modes:EcomMode[]=['free','selling_point','promo_poster','video_cover','detail_slice']
 const layers=Array.isArray(raw.layers)?raw.layers.slice(0,24).map(v=>{const l=record(v);const kind:EcomLayer['kind']=l.kind==='image'||l.kind==='rect'?l.kind:'text';const d=makeLayer(kind);return {id:str(l.id,d.id),kind,x:num(l.x,10,0,100),y:num(l.y,12,0,100),w:num(l.w,80,1,100),h:num(l.h,18,1,100),color:color(l.color,d.color),text:str(l.text),fontSize:num(l.fontSize,56,12,180),opacity:num(l.opacity,1,0,1)}}):base.layers
 const callouts=Array.isArray(raw.callouts)?raw.callouts.slice(0,2).map(v=>{const p=record(v);return{x:num(p.x,.5,.08,.92),y:num(p.y,.5,.08,.92),label:str(p.label)}}):base.callouts
 return {products,productId:products.some(p=>p.id===raw.productId)?String(raw.productId):products[0].id,mode:modes.includes(raw.mode as EcomMode)?raw.mode as EcomMode:'free',width:num(raw.width,1080,768,1600),height:num(raw.height,1350,768,1920),background:color(raw.background,base.background),layers,callouts}
}
export function reorderLayer(layers:EcomLayer[],id:string,direction:-1|1):EcomLayer[]{const i=layers.findIndex(v=>v.id===id);const j=i+direction;if(i<0||j<0||j>=layers.length)return layers;const result=layers.slice();[result[i],result[j]]=[result[j],result[i]];return result}
export function layerBounds(layer:EcomLayer,width:number,height:number){return {x:layer.x*width/100,y:layer.y*height/100,w:layer.w*width/100,h:layer.h*height/100}}

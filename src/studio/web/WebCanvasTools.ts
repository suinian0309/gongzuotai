import {canvasId,canvasNodeLimit,canvasEdgeLimit,decodeCanvas,serializeCanvas,type CanvasDraft,type CanvasDraftNode} from './WebCanvasModel'
import {fitNodeSize} from './vendor/infinite-canvas/canvas-node-size'

export const canvasHistoryLimit=20
const historyChars=24*1024*1024
export type CanvasHistory={past:CanvasDraft[];future:CanvasDraft[]}
const approx=(doc:CanvasDraft)=>doc.title.length+doc.edges.length*180+doc.nodes.reduce((sum,n)=>sum+240+n.title.length+n.text.length+(n.image?.length||0),0)
function bounded(docs:CanvasDraft[]){
 let used=0,begin=docs.length
 while(begin>0&&docs.length-begin<canvasHistoryLimit){const next=approx(docs[begin-1]);if(used+next>historyChars)break;used+=next;begin--}
 return docs.slice(begin)
}
export function recordCanvasHistory(history:CanvasHistory,doc:CanvasDraft):CanvasHistory{return {past:bounded([...history.past,doc]),future:[]}}
export function stepCanvasHistory(history:CanvasHistory,current:CanvasDraft,mode:'undo'|'redo'):{history:CanvasHistory;document?:CanvasDraft}{
 const undo=mode==='undo',source=undo?history.past:history.future
 if(!source.length)return {history}
 const document=source[source.length-1]
 return {document,history:undo?{past:source.slice(0,-1),future:bounded([...history.future,current])}:{past:bounded([...history.past,current]),future:source.slice(0,-1)}}
}

function dependencyOrder(doc:CanvasDraft){
 const ids=doc.nodes.map(n=>n.id),adjacent=new Map(ids.map(id=>[id,[] as string[]])),degree=new Map(ids.map(id=>[id,0])),depth=new Map(ids.map(id=>[id,0]))
 for(const e of doc.edges){adjacent.get(e.source)?.push(e.target);if(degree.has(e.target))degree.set(e.target,(degree.get(e.target)||0)+1)}
 const queue=ids.filter(id=>degree.get(id)===0),order:string[]=[]
 while(queue.length){const id=queue.shift()!;order.push(id)
  for(const next of adjacent.get(id)||[]){depth.set(next,Math.max(depth.get(next)||0,(depth.get(id)||0)+1));degree.set(next,(degree.get(next)||0)-1);if(degree.get(next)===0)queue.push(next)}
 }
 const used=new Set(order),unresolved=ids.filter(id=>!used.has(id))
 const base=Math.max(-1,...order.map(id=>depth.get(id)||0))+1
 unresolved.forEach((id,i)=>depth.set(id,base+Math.floor(i/6)))
 return {order:[...order,...unresolved],depth,unresolved:unresolved.length}
}
/** Deterministic dependency layout; unresolved cycles are preserved and placed after acyclic layers. */
export function layoutCanvasDraft(doc:CanvasDraft){
 const {depth,order,unresolved}=dependencyOrder(doc),byId=new Map(doc.nodes.map(n=>[n.id,n])),positions=new Map<string,{x:number;y:number}>()
 const layerKeys=[...new Set(order.map(id=>depth.get(id)!))].sort((a,b)=>a-b)
 let x=50
 for(const layer of layerKeys){
  const ids=order.filter(id=>depth.get(id)===layer)
  for(let offset=0;offset<ids.length;offset+=6){const col=ids.slice(offset,offset+6);let y=50,w=0
   for(const id of col){const n=byId.get(id)!;positions.set(id,{x,y});y+=n.height+72;w=Math.max(w,n.width)}
   x+=w+110
  }
 }
 return {document:{...doc,nodes:doc.nodes.map(n=>({...n,position:positions.get(n.id)||n.position}))},unresolved}
}
export type TemplateId='creative'|'video'|'commerce'
export const canvasTemplates:{id:TemplateId;name:string;cards:{title:string;text:string}[];links:[number,number][]}[]=[
 {id:'creative',name:'内容创作流程',cards:[{title:'创作目的',text:'明确目标受众、素材来源和最终交付内容。'},{title:'文案草稿',text:'写出核心信息、开头与行动建议。'},{title:'编辑检查',text:'核对事实、语气、授权和交付要求。'}],links:[[0,1],[1,2]]},
 {id:'video',name:'视频分镜流程',cards:[{title:'故事及人物',text:'列出原创主题、场景和人物视觉特征。'},{title:'镜头清单',text:'逐镜头整理时长、画面、机位与转场。'},{title:'参考素材',text:'整理已经获权的素材，手动添加本机图像节点。'},{title:'发布前检查',text:'确认镜头连续、比例、版权及真实规格。'}],links:[[0,1],[0,2],[1,3],[2,3]]},
 {id:'commerce',name:'电商产品视觉流程',cards:[{title:'商品资料',text:'只记录真实商品名称、规格、照片与目标客户。'},{title:'主图创意',text:'规划背景和产品构图，不虚构商品功能。'},{title:'详情图文',text:'根据实物资料撰写卖点、适用场景和注意事项。'}],links:[[0,1],[0,2]]},
]
export function appendCanvasTemplate(doc:CanvasDraft,id:TemplateId):CanvasDraft{
 const t=canvasTemplates.find(x=>x.id===id);if(!t)throw Error('未知画布模板')
 if(doc.nodes.length+t.cards.length>canvasNodeLimit||doc.edges.length+t.links.length>canvasEdgeLimit)throw Error('当前画布容量不足，未添加模板')
 const y=Math.max(0,...doc.nodes.map(n=>n.position.y+n.height))+100
 const nodes=t.cards.map((card,i):CanvasDraftNode=>({id:canvasId(),kind:'text',title:card.title,text:card.text,position:{x:50+i*340,y},width:280,height:220}))
 const edges=t.links.map(([a,b])=>({id:canvasId(),source:nodes[a].id,target:nodes[b].id}))
 const result={...doc,nodes:[...doc.nodes,...nodes],edges:[...doc.edges,...edges]}
 serializeCanvas(result);return result
}
export function searchCanvasNodes(doc:Pick<CanvasDraft,'nodes'>,query:string){
 const compact=(s:string)=>s.toLowerCase().replace(/\s+/gu,'')
 const term=compact(query.trim().slice(0,160));if(!term)return []
 // Match user-authored text and title only. Never read image bytes.
 return doc.nodes.filter(n=>compact(n.title).includes(term)||compact(n.text).includes(term))
}
export function canvasToPrompt(doc:CanvasDraft,selected:string[]=[]){
 const chosen=selected.length?new Set(selected):new Set(doc.nodes.map(n=>n.id))
 const subset={...doc,nodes:doc.nodes.filter(n=>chosen.has(n.id)),edges:doc.edges.filter(e=>chosen.has(e.source)&&chosen.has(e.target))}
 if(!subset.nodes.length)throw Error('没有可整理的节点')
 const {order,unresolved}=dependencyOrder(subset),byId=new Map(subset.nodes.map(n=>[n.id,n])),number=new Map(order.map((id,i)=>[id,i+1]))
 const text= ['工作流草稿：'+doc.title,'请按实际需要整理以下创作内容；未确认的资料不要编造。',...(unresolved?['注意：部分节点存在循环连接或循环依赖，保留为人工讨论项。']:[])]
 for(const id of order){const n=byId.get(id)!;text.push('【'+number.get(id)+'】'+(n.title||'未命名节点')+(n.kind==='image'?'（本机图像；未附图片）':''),n.text||'（待补充）')}
 if(subset.edges.length){text.push('连接关系（只表示草稿依赖，不自动执行）：');for(const e of subset.edges)text.push('步骤 '+number.get(e.source)+' → 步骤 '+number.get(e.target))}
 const result=text.join('\n');if(result.length>32768)throw Error('工作流文稿超过 32K 字符；请选中部分节点或精简内容再整理')
 return result
}

const maxPngSide=4096
function bounds(doc:CanvasDraft){
 if(!doc.nodes.length)throw Error('画布没有节点，无法导出图片')
 const left=Math.min(...doc.nodes.map(n=>n.position.x))-40,top=Math.min(...doc.nodes.map(n=>n.position.y))-40
 const right=Math.max(...doc.nodes.map(n=>n.position.x+n.width))+40,bottom=Math.max(...doc.nodes.map(n=>n.position.y+n.height))+40
 return {left,top,width:right-left,height:bottom-top}
}
function wrapText(ctx:CanvasRenderingContext2D,text:string,x:number,y:number,width:number,maxHeight:number,lineHeight:number){
 const maxLines=Math.max(0,Math.floor(maxHeight/lineHeight));if(!maxLines)return
 let line='',lines=0,clipped=false
 for(const ch of text){
  if(ch==='\n'||ctx.measureText(line+ch).width>width){
   if(lines===maxLines-1){clipped=true;break}
   ctx.fillText(line,x,y+lineHeight*lines++);line=ch==='\n'?'':ch
  }else line+=ch
 }
 if(clipped){while(line&&ctx.measureText(line+'…').width>width)line=line.slice(0,-1);line+='…'}
 if(line&&lines<maxLines)ctx.fillText(line,x,y+lineHeight*lines)
}
/** Standard PNG preview of visible nodes and edges, no remote resources or custom scripts. */
export async function exportCanvasPng(document:CanvasDraft):Promise<{blob:Blob;reduced:boolean}>{
 const doc=decodeCanvas(document),frame=bounds(doc),scale=Math.min(1,maxPngSide/frame.width,maxPngSide/frame.height,Math.sqrt(16_000_000/(frame.width*frame.height)))
 const canvas=window.document.createElement('canvas');canvas.width=Math.max(1,Math.ceil(frame.width*scale));canvas.height=Math.max(1,Math.ceil(frame.height*scale))
 const ctx=canvas.getContext('2d');if(!ctx)throw Error('浏览器无法导出画布位图')
 ctx.fillStyle='#f8fafb';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.scale(scale,scale);ctx.translate(-frame.left,-frame.top)
 const nodes=new Map(doc.nodes.map(n=>[n.id,n]))
 ctx.strokeStyle='#7894b3';ctx.fillStyle='#7894b3';ctx.lineWidth=2
 for(const edge of doc.edges){const a=nodes.get(edge.source)!,b=nodes.get(edge.target)!,ax=a.position.x+a.width,ay=a.position.y+a.height/2,bx=b.position.x,by=b.position.y+b.height/2,curve=Math.max(45,Math.abs(bx-ax)*.45)
  ctx.beginPath();ctx.moveTo(ax,ay);ctx.bezierCurveTo(ax+curve,ay,bx-curve,by,bx,by);ctx.stroke()
  ctx.beginPath();ctx.moveTo(bx,by);ctx.lineTo(bx-10,by-5);ctx.lineTo(bx-10,by+5);ctx.closePath();ctx.fill()
 }
 const font='system-ui, "Microsoft YaHei", sans-serif'
 for(const n of doc.nodes){const {x,y}=n.position
  ctx.save();ctx.beginPath();ctx.roundRect(x,y,n.width,n.height,9);ctx.fillStyle='#fff';ctx.fill();ctx.strokeStyle='#c5d5e2';ctx.lineWidth=1.5;ctx.stroke();ctx.clip()
  ctx.fillStyle='#dfebf4';ctx.fillRect(x,y,n.width,28);ctx.fillStyle='#294664';ctx.font='600 13px '+font;ctx.textBaseline='top';ctx.fillText(n.kind==='image'?'本机图像':'文字草稿',x+10,y+8)
  ctx.fillStyle='#202d3d';ctx.font='600 15px '+font;wrapText(ctx,n.title,x+10,y+38,n.width-20,22,20)
  let textY=y+64
  if(n.image){const img=new Image();img.src=n.image;await img.decode();if(!img.naturalWidth||!img.naturalHeight||img.naturalWidth>1280||img.naturalHeight>1280)throw Error('存在不可导出的图像')
   const fit=fitNodeSize(img.naturalWidth,img.naturalHeight,n.width-24,Math.max(16,n.height-112))
   ctx.drawImage(img,x+(n.width-fit.width)/2,textY,fit.width,fit.height);textY+=fit.height+10
  }
  ctx.fillStyle='#4b5969';ctx.font='13px '+font;wrapText(ctx,n.text,x+10,textY,n.width-20,Math.max(0,y+n.height-textY-10),19);ctx.restore()
 }
 const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('PNG 编码失败')), 'image/png'))
 return {blob,reduced:scale<1}
}
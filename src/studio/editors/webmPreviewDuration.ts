// Only finalizes our own Chromium MediaRecorder streaming WebM. It does not
// parse arbitrary user files, transcode media, or create audio. The live
// unknown-size segment has no precomputed SeekHead/Cues offsets to rewrite.
type Element={id:number;start:number;sizeStart:number;sizeBytes:number;data:number;end:number;unknown:boolean}
function vint(b:Uint8Array,offset:number,asId:boolean):{value:number;width:number;unknown:boolean}|undefined{
 if(offset>=b.length||!b[offset])return undefined
 let mask=128,width=1;while(!(b[offset]&mask)){mask>>=1;width++}
 if(width>(asId?4:8)||offset+width>b.length)return undefined
 let v=BigInt(asId?b[offset]:b[offset]&~mask)
 for(let i=1;i<width;i++)v=(v<<8n)|BigInt(b[offset+i])
 const unknown=!asId&&v===((1n<<BigInt(7*width))-1n)
 if(v>BigInt(Number.MAX_SAFE_INTEGER)&&!unknown)return undefined
 return {value:unknown?0:Number(v),width,unknown}
}
function element(b:Uint8Array,start:number):Element|undefined{
 const i=vint(b,start,true);if(!i)return undefined
 const sizeStart=start+i.width,s=vint(b,sizeStart,false);if(!s)return undefined
 const data=sizeStart+s.width
 return {id:i.value,start,sizeStart,sizeBytes:s.width,data,end:s.unknown?b.length:data+s.value,unknown:s.unknown}
}
function fixedSize(n:number,width:number){
 if(n<0||BigInt(n)>=(1n<<BigInt(width*7))-1n)return undefined
 const out=new Uint8Array(width);let v=BigInt(n)|(1n<<BigInt(width*7))
 for(let i=width-1;i>=0;i--){out[i]=Number(v&255n);v>>=8n}
 return out
}
function int(data:Uint8Array){let v=0;for(const b of data)v=v*256+b;return v}
const ids={ebml:0x1a45dfa3,segment:0x18538067,info:0x1549a966,scale:0x2ad7b1,duration:0x4489,muxing:0x4d80,writing:0x5741,tracks:0x1654ae6b,cluster:0x1f43b675}
export type DurationPatch={sizeStart:number;dataStart:number;infoEnd:number;size:Uint8Array;duration:Uint8Array}
/** Detect the unordered live-stream form the Chromium encoder creates.
 * Return undefined for existing metadata or any indexed/unfamiliar layout;
 * the caller leaves those bytes untouched and independently decodes the result.
 */
export function chromiumDurationPatch(head:Uint8Array,elapsedMs:number):DurationPatch|undefined{
 if(!Number.isFinite(elapsedMs)||elapsedMs<=0||elapsedMs>62000)return undefined
 const ebml=element(head,0);if(!ebml||ebml.id!==ids.ebml||ebml.unknown)return undefined
 const segment=element(head,ebml.end);if(!segment||segment.id!==ids.segment||!segment.unknown)return undefined
 const info=element(head,segment.data);if(!info||info.id!==ids.info||info.unknown||info.end>=head.length)return undefined
 const tracks=element(head,info.end);if(!tracks||tracks.id!==ids.tracks||tracks.unknown||tracks.end>=head.length)return undefined
 const firstCluster=element(head,tracks.end);if(!firstCluster||firstCluster.id!==ids.cluster||!firstCluster.unknown)return undefined
 let scale=1_000_000,mux='',writing=''
 for(let o=info.data;o<info.end;){
  const e=element(head,o);if(!e||e.unknown||e.end>info.end||e.end<=o)return undefined
  if(e.id===ids.duration)return undefined
  const payload=head.subarray(e.data,e.end)
  if(e.id===ids.scale)scale=int(payload)
  if(e.id===ids.muxing)mux=new TextDecoder().decode(payload)
  if(e.id===ids.writing)writing=new TextDecoder().decode(payload)
  o=e.end
 }
 if(mux!=='Chrome'||writing!=='Chrome'||!Number.isSafeInteger(scale)||scale<=0)return undefined
 const duration=new Uint8Array(11);duration.set([0x44,0x89,0x88]);new DataView(duration.buffer).setFloat64(3,elapsedMs*1_000_000/scale)
 const size=fixedSize(info.end-info.data+duration.length,info.sizeBytes)
 if(!size)return undefined
 return {sizeStart:info.sizeStart,dataStart:info.data,infoEnd:info.end,size,duration}
}
export async function finalizeChromiumWebm(blob:Blob,elapsedMs:number):Promise<Blob>{
 const head=new Uint8Array(await blob.slice(0,65536).arrayBuffer()),patch=chromiumDurationPatch(head,elapsedMs)
 if(!patch)return blob
 return new Blob([blob.slice(0,patch.sizeStart),new Uint8Array(patch.size),blob.slice(patch.dataStart,patch.infoEnd),new Uint8Array(patch.duration),blob.slice(patch.infoEnd)],{type:'video/webm'})
}

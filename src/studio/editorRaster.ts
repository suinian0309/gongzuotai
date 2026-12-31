import {allowedGraphicImage} from './editors/graphicDocument'
// Accept local raster data only. A URL is never fetched and SVG never enters
// project markup. Verify the actual magic bytes as well as the declaration.
export function safeEditorRaster(source:unknown):source is string {
  if(!allowedGraphicImage(source))return false
  const match=/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(source)
  if(!match||match[2]!.length%4!==0)return false
  try{
    const prefix=atob(match[2]!.slice(0,16))
    const bytes=Array.from(prefix,c=>c.charCodeAt(0))
    if(match[1]==='png')return bytes.length>=8&&[137,80,78,71,13,10,26,10].every((n,i)=>bytes[i]===n)
    if(match[1]==='jpeg')return bytes[0]===255&&bytes[1]===216&&bytes[2]===255
    return prefix.slice(0,4)==='RIFF'&&prefix.slice(8,12)==='WEBP'
  }catch{return false}
}

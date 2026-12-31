/** User-initiated local export; Android WebView uses its existing document picker. */
export async function downloadEditorFile(blob:Blob,filename:string):Promise<void>{
 const desktop=(window as Window&{studio?:{saveEditor?:(data:string,name:string)=>Promise<boolean>}}).studio
 const android=(window as Window&{StudioAndroid?:{saveEditor?:(data:string,name:string)=>void}}).StudioAndroid
 if(android?.saveEditor||desktop?.saveEditor){
  if(blob.size>32*1024*1024)throw new Error('文件超过移动端导出上限（32 MB），请使用桌面端导出')
  const reader=new FileReader()
  const value=await new Promise<string>((ok,fail)=>{reader.onload=()=>ok(String(reader.result));reader.onerror=()=>fail(new Error('读取导出文件失败'));reader.readAsDataURL(blob)})
  if(desktop?.saveEditor){if(!await desktop.saveEditor(value,filename))throw new Error('已取消导出')}
  else android!.saveEditor!(value,filename)
  return
 }
 const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=filename;a.style.display='none';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60_000)
}

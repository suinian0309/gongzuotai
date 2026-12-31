const {contextBridge,ipcRenderer}=require('electron')
contextBridge.exposeInMainWorld('studio',{send:req=>ipcRenderer.invoke('studio:send',req),saveEditor:(data,name)=>ipcRenderer.invoke('studio:save-editor',data,name)})

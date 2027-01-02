const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron')
const { join } = require('node:path')
const { pathToFileURL } = require('node:url')
const { relay } = require('./relay.cjs')
const {registerAccountIpc}=require('./account-desktop.cjs')
const {registerWorkspaceIpc}=require('./workspace-desktop.cjs')
const base = require('./endpoint.json')
const file = join(__dirname,'web','index.html')
app.whenReady().then(() => {
  const win = new BrowserWindow({width:1380,height:890,minWidth:700,minHeight:560,
    autoHideMenuBar:true,webPreferences:{preload:join(__dirname,'preload.cjs'),
    contextIsolation:true,nodeIntegration:false,sandbox:true}})
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}))
  win.webContents.on('will-navigate',event=>event.preventDefault())
  win.webContents.session.setPermissionRequestHandler((_wc,_perm,cb)=>cb(false))
  ipcMain.handle('studio:send',async (e,req)=>{
    if(e.senderFrame!==win.webContents.mainFrame || e.senderFrame.url!==pathToFileURL(file).href) throw Error('无效来源')
    return await relay(base,req)
  })
  ipcMain.handle('studio:save-editor',async(e,data,name)=>{
    if(e.senderFrame!==win.webContents.mainFrame||e.senderFrame.url!==pathToFileURL(file).href)throw Error('无效来源')
    if(typeof data!=='string'||data.length>48*1024*1024||typeof name!=='string'||name.length>160||/[\\/:*?"<>|\u0000-\u001f]/.test(name))throw Error('导出文件无效')
    const match=/^data:(image\/png|image\/jpeg|image\/webp|application\/json|text\/html|text\/plain|text\/markdown|text\/csv|application\/zip|video\/webm)(?:;charset=utf-8)?;base64,([a-zA-Z0-9+/]+={0,2})$/.exec(data)
    if(!match)throw Error('不支持此导出格式')
    const bytes=Buffer.from(match[2],'base64')
    if(!bytes.length||bytes.length>32*1024*1024||bytes.toString('base64')!==match[2])throw Error('导出数据无效，请减少文件大小')
    if(match[1]==='video/webm'&&(!name.toLowerCase().endsWith('.webm')||bytes.length<256||bytes.subarray(0,4).toString('hex')!=='1a45dfa3'))throw Error('预演视频容器无效')
    const result=await dialog.showSaveDialog(win,{defaultPath:name})
    if(result.canceled||!result.filePath)return false
    await require('node:fs/promises').writeFile(result.filePath,bytes)
    return true
  })
  registerAccountIpc({ipcMain,win,origin:pathToFileURL(file).href,shell})
  const closeStorage=registerWorkspaceIpc({ipcMain,win,origin:pathToFileURL(file).href,
    directory:join(app.getPath('userData'),'studio-workspace')})
  let draining=false
  const drainBeforeQuit=e=>{
    e.preventDefault()
    if(draining)return
    draining=true
    void closeStorage().finally(()=>{app.removeListener('before-quit',drainBeforeQuit);app.quit()})
  }
  app.on('before-quit',drainBeforeQuit)
  win.loadFile(file)
})
app.on('window-all-closed',()=>app.quit())

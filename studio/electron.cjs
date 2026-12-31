const { app, BrowserWindow, ipcMain } = require('electron')
const { join } = require('node:path')
const { pathToFileURL } = require('node:url')
const { relay } = require('./relay.cjs')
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
  win.loadFile(file)
})
app.on('window-all-closed',()=>app.quit())

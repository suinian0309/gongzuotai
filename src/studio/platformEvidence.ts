// Runtime evidence only. No user agent, package marketing claims, network
// probe, account ID, token, or model request is needed for these labels.
export type WorkspaceEvidence={loaded:boolean;storageReady:boolean;hostConfigured:boolean;hostBlocked:boolean;deviceOnly:boolean;saveWarning:boolean}
type BridgeEvidence={sender:boolean;workspace:boolean;exporter:boolean;account:boolean;catalog:boolean}
export type RuntimeEvidence={native:BridgeEvidence;android:{sender:boolean;exporter:boolean};dsh:boolean;loopbackWeb:boolean;browserDownload:boolean;locks:boolean;endpointConfigured:boolean}
export type RuntimeKind='desktop'|'android'|'dsh'|'local-web'|'web'|'ambiguous'
export type CapabilityRow={title:string;status:'已检测'|'待验证'|'不可用'|'有限';detail:string}
function callable(value:unknown,key:string){
 try{return !!value&&typeof (value as Record<string,unknown>)[key]==='function'}catch{return false}
}
type WindowView=Pick<Window,'location'|'document'|'navigator'> & {studio?:unknown;StudioAndroid?:unknown}
export function readRuntimeEvidence(view:WindowView,dsh:boolean,endpointConfigured:boolean):RuntimeEvidence{
 let native:unknown,android:unknown,browserDownload=false,locks=false,loopbackWeb=false
 try{native=view.studio;android=view.StudioAndroid}catch{}
 try{browserDownload=typeof URL.createObjectURL==='function'&&typeof Blob==='function'&&'download' in view.document.createElement('a')}catch{}
 try{locks=callable(view.navigator.locks,'request')&&callable(view.navigator.locks,'query')}catch{}
 try{loopbackWeb=view.location.protocol==='http:'&&view.location.hostname==='127.0.0.1'}catch{}
 return {native:{sender:callable(native,'send'),workspace:callable(native,'workspaceGet')&&callable(native,'workspaceSave'),exporter:callable(native,'saveEditor'),
  account:callable(native,'accountLogin')&&callable(native,'accountProfile')&&callable(native,'accountLogout'),catalog:callable(native,'accountCatalog')},
  android:{sender:callable(android,'send'),exporter:callable(android,'saveEditor')},dsh,loopbackWeb,browserDownload,locks,endpointConfigured}
}
export function getRuntimeKind(e:RuntimeEvidence):RuntimeKind{
 const n=e.native.sender,a=e.android.sender
 if([n,a,e.dsh].filter(Boolean).length>1)return 'ambiguous'
 return e.dsh?'dsh':n?'desktop':a?'android':e.loopbackWeb?'local-web':'web'
}
export const runtimeLabel:Record<RuntimeKind,string>={desktop:'桌面原生桥（Windows 版接口）',android:'Android 原生桥',dsh:'Harness / DSH 宿主', 'local-web':'本机网页',web:'普通网页',ambiguous:'宿主桥冲突'}
export type HostAuth='unchecked'|'available'|'unavailable'|'failed'
export function getCapabilityRows(e:RuntimeEvidence,w:WorkspaceEvidence,auth:HostAuth):CapabilityRow[]{
 const kind=getRuntimeKind(e),rows:CapabilityRow[]=[]
 const add=(title:string,status:CapabilityRow['status'],detail:string)=>rows.push({title,status,detail})
 if(w.hostBlocked||w.saveWarning)add('本机工作区','有限','检测到保存、冲突或 Host 连接问题。请优先另存并导出工程或恢复副本；不保证新修改已落盘。')
 else if(!w.loaded)add('本机工作区','待验证','当前还在读取作品和项目，请等待加载。')
 else if(!w.storageReady)add('本机工作区','不可用','当前工作区未成功读取。请保留正文，并尝试导出可用的作品。')
 else if(w.hostConfigured&&!w.deviceOnly)add('本机工作区','已检测',kind==='desktop'&&e.native.workspace?'已读取版本化桌面 Host 工作区。最近一次加载成功不代表每一次保存或备份成功。':'已读取 Host 工作区。存储由当前宿主管理；尚不能认定是跨设备共享或账号隔离。')
 else add('本机工作区','已检测','已读取设备本机的浏览器工作区。作品和项目留在当前设备/宿主空间；不等同于站点账号同步。')
 add('离线创作','有限','本机编辑器、项目草稿及本机素材可在当前应用尝试离线使用；远端媒体链接、模型生成、账号和任务追踪需要网络。本项未探测断网或离线重新安装。')
 if(e.locks)add('正文防丢','有限','检测到跨窗口锁接口。仍须在正文页明确同意本机保留，并以实际保存状态为准。')
 else add('正文防丢','不可用','未检测到可用于区分窗口的锁接口；请及时另存或导出正文。')
 if(kind==='ambiguous'||e.native.exporter&&e.android.exporter)add('文件导出','不可用','检测到互相冲突的宿主桥。为防止发送到错误宿主，不在此处试导出。')
 else if(kind==='desktop'&&e.native.exporter)add('文件导出','已检测','桌面文件对话框接口存在。选择路径并确认成功后才算导出。')
 else if(kind==='android'&&e.android.exporter)add('文件导出','已检测','Android 系统文件选择器接口存在；本应用只发起选择，实际写入结果以系统提示为准。')
 else if(e.browserDownload&&!e.native.exporter&&!e.android.exporter)add('文件导出','有限','提供浏览器下载入口；宿主环境或浏览器可能阻止下载，请用合成文本测试。')
 else add('文件导出','不可用','未检测到可安全选择的导出路径。可先复制编辑器正文，待宿主修复后导出工程。')
 if(kind==='desktop'&&e.native.account)add('站点 OAuth','待验证','已检测桌面只读授权入口；B 候选部署、客户端登记和真实账号回调尚未由本页验证。登录只在账号面板主动进行。')
 else if(kind==='dsh')add('站点 OAuth',auth==='available'?'待验证':auth==='unchecked'?'待验证':'不可用',auth==='available'?'本机 Host 回传授权入口可用。站点部署、真实账号与授权结果仍待验证。':auth==='unchecked'?'尚未主动检查 Host 授权能力。':auth==='failed'?'Host 能力检查失败；请修复宿主连接，不回落生产站。':'Host 拒绝或未启用账号授权，暂时不可用。')
 else if(kind==='android')add('站点 OAuth','不可用','尚无独立的、已验证的 Android HTTPS App Link 授权回调；未开放原生站点账号登录。')
 else if(kind==='ambiguous')add('站点 OAuth','不可用','宿主桥冲突，需先确认真正的客户端。')
 else add('站点 OAuth','不可用','网页尚无经过验证的独立会话授权后端；不通过浏览器抓取或传递令牌。')
 if(kind==='desktop'&&e.native.account&&e.native.catalog)add('授权组 / 模型 / 规格 / 价格','待验证','桌面只读目录桥存在；需用户明确选取授权范围，按站点实际返回读取分组、模型、规格和售价快照。不创建付费任务。')
 else add('授权组 / 模型 / 规格 / 价格','不可用','当前环境未检测到完整的只读 OAuth 目录接口。不以 API Key、其他账号或猜测数据替代授权目录。')
 const gateway=kind!=='ambiguous'&&e.endpointConfigured&&(e.native.sender||e.android.sender||kind==='local-web'||e.dsh)
 add('实际生成与计费',gateway?'待验证':'不可用',gateway?'只保留独立的用户手工 API Key 模式。须明确验证连接与模型后才能主动创建收费任务；本页不发送模型请求、不验证费用、不自动重提。':'没有确认可用的本机网关调用入口或网关配置。可先使用本机项目和编辑工具。')
 add('跨设备协作与正式发行','待验证','未在此页面验证账号数据隔离、自动同步、发行签名、真实上游、正式计费或四端发布。手动工程导入/导出不是云同步。')
 return rows
}
export function canTestFileExport(e:RuntimeEvidence,w:WorkspaceEvidence){
 if(!w.loaded)return false
 const kind=getRuntimeKind(e)
 return kind!=='ambiguous'&&(
  kind==='desktop'&&e.native.exporter&&!e.android.exporter||kind==='android'&&e.android.exporter&&!e.native.exporter||
  e.browserDownload&&!e.native.exporter&&!e.android.exporter)
}

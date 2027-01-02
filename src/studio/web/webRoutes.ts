export const webRoutes=['home','create','models','drama','canvas','projects','assets','tasks','profile','inspiration','write','settings','reference','skills','dialogue','help'] as const
export type WebRoute=typeof webRoutes[number]
export const webLabels:Record<WebRoute,string>={home:'首页',create:'创作台',models:'模型广场',drama:'短剧片场',canvas:'无限画布',projects:'专业工坊',assets:'作品与素材',tasks:'任务中心',profile:'个人中心',inspiration:'灵感库',write:'写作',settings:'连接设置',reference:'参考片段分析',skills:'创作技能库',dialogue:'AI 对话',help:'使用指南'}
export function readWebRoute(value:string):WebRoute {const s=value.replace(/^#\/?/,'').split(/[?\/]/)[0];return (webRoutes as readonly string[]).includes(s)?s as WebRoute:'home'}
export const legacyDestination:Partial<Record<WebRoute,number>>={projects:6,drama:6,assets:4,tasks:7,write:3,settings:5,inspiration:0}

import {type WebRoute} from './webRoutes'
export function WebHelp({go}:{go:(r:WebRoute)=>void}){
 return <div className="kw-section kw-help"><small>STUDIO HANDBOOK</small><h1>创作指南</h1>{[
 ['怎么开始？','在创作台写提示词，选模型、画幅与规格。可使用本机演示练习确认与查询，演示不生成模型结果。','create'],
 ['没有模型接口也能做什么？','专业工坊可手动写作、编排图文、拆分镜头、导出字幕及静音预演。请使用有权使用的素材。','projects'],
 ['浏览器数据在哪里？','本地作品、项目与版本保存在这个浏览器的存储空间。不要把它当作云端备份；重要工程请导出后测试恢复。','assets'],
 ['余额、预扣和最终扣款相同吗？','不同。余额、任务预扣及结算都应以站点可信回执为准。没有记录时显示未知，而不是 0。','profile'],
 ['断线后会重发吗？','不要把超时当作失败。先查原操作的回执，确认没有重复账单后再决定是否新开任务。','tasks'],
 ].map(([q,a,r])=><details key={q}><summary>{q}</summary><p>{a}</p><button onClick={()=>go(r as WebRoute)}>进入相关页面 →</button></details>)}<p><a href="./licenses/web-sources.txt" target="_blank" rel="noreferrer">开源来源与使用范围</a> · <a href="./licenses/index.txt" target="_blank" rel="noreferrer">第三方许可目录</a></p></div>
}
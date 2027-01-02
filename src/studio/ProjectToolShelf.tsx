import {Suspense,useId,useState,type ReactNode} from 'react'
import './projectToolShelf.css'
export type ProjectTool={key:string;label:string;content:ReactNode}
export function ProjectToolShelf({tools}:{tools:ProjectTool[]}){
 const [active,set]=useState(''),id=useId(),item=tools.find(t=>t.key===active)
 return <div className="kc-tool-shelf" aria-label="项目工具"><div role="group" aria-label="选择项目工具"><span>项目工具</span>{tools.map(t=><button key={t.key} type="button" aria-expanded={item?.key===t.key} aria-controls={id} onClick={()=>set(v=>v===t.key?'':t.key)}>{t.label}</button>)}</div>{item&&<div id={id} role="region" aria-label={item.label} className="kc-tool-body"><Suspense fallback={<p role="status">正在打开本地项目工具…</p>}>{item.content}</Suspense></div>}</div>
}

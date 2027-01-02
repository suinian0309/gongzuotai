// Synthetic component harness; not included in Studio production bundles.
import {useState} from 'react'
import {createRoot} from 'react-dom/client'
import WebCreatorDesk,{createDemoWebCatalog,type WebOrderDraft,type WebModel} from '../../src/studio/web/WebCreatorDesk'
const example=[...createDemoWebCatalog(),{
 id:'fixture-authorized-video',label:'计价合成测试',vendor:'测试厂商',kind:'video',
 ratios:['16:9'],durations:[5,10],resolutions:['720p'],evidence:'gateway',invokable:true,
 description:'仅测试提供价格字段时的本机计算；非真实站点或真实价格。',billing:{basis:'second',amount:.035,unit:'USD'}
} satisfies WebModel]
function Harness(){
 const [mode,setMode]=useState<'models'|'create'>('models'),[draft,setDraft]=useState<WebOrderDraft>(),[route,setRoute]=useState('')
 return <><WebCreatorDesk mode={mode} catalog={example} onModeChange={setMode} onReview={setDraft} onNavigate={setRoute}/>
  <output id="fixture-draft">{draft?JSON.stringify(draft):''}</output><output id="fixture-route">{route}</output></>
}
createRoot(document.getElementById('root')!).render(<Harness/>)

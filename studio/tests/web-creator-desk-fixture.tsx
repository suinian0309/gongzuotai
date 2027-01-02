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
 const [mode,setMode]=useState<'models'|'create'>('models'),[draft,setDraft]=useState<WebOrderDraft>(),[route,setRoute]=useState(''),[prefill,setPrefill]=useState<{id:string;text:string}>(),[reviews,setReviews]=useState(0),[assets,setAssets]=useState([{id:'fixture-local-asset-1',label:'自有参考图',kind:'image' as const},{id:'fixture-local-video-2',label:'参考片段',kind:'video' as const}])
 return <><WebCreatorDesk mode={mode} catalog={example} assets={assets} onModeChange={setMode} prefill={prefill} onReview={d=>{setDraft(d);setReviews(v=>v+1)}} onNavigate={setRoute}/>
  <section id="fixture-prefill"><button onClick={()=>setPrefill({id:'prefill-1',text:'来自导演的外部原稿 A'})}>回填 A</button><button onClick={()=>setPrefill({id:'prefill-2',text:'来自画布的外部原稿 B'})}>回填 B</button><button onClick={()=>setPrefill({id:'prefill-2',text:'重复事件不得替代原稿'})}>重复 B</button><button onClick={()=>setPrefill({id:'prefill-3',text:'来自参考片段的原稿 C'})}>回填 C</button><button onClick={()=>setPrefill({id:'prefill-4',text:'字'.repeat(16001)})}>超长回填</button><button onClick={()=>setAssets(old=>old.filter(a=>a.id!=='fixture-local-asset-1'))}>模拟素材已移除</button></section><output id="fixture-reviews">{reviews}</output>
  <output id="fixture-draft">{draft?JSON.stringify(draft):''}</output><output id="fixture-route">{route}</output></>
}
createRoot(document.getElementById('root')!).render(<Harness/>)

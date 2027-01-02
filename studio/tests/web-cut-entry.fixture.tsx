/* Isolated QA host for the actual editor; not imported by the product. */
import {useState} from 'react'
import {createRoot} from 'react-dom/client'
import StoryboardEditor from '../../src/studio/editors/StoryboardEditor'
import {CutTimelineWeb} from '../../src/studio/editors/CutTimelineContext'
const key='kc-cut-test'
const seed={kind:'storyboard',schema:1,shots:[
 {id:'a',title:'第一镜 测试',seconds:1,type:'中景',movement:'固定',visual:'测试画面一',dialogue:'',notes:''},
 {id:'b',title:'第二镜 测试',seconds:1,type:'中景',movement:'固定',visual:'测试画面二',dialogue:'',notes:''}],versions:[]}
function Host(){const [doc,setDoc]=useState<Record<string,unknown>>(()=>JSON.parse(localStorage.getItem(key)||JSON.stringify(seed)))
return <CutTimelineWeb.Provider value={!location.search.includes('native')}><StoryboardEditor projectId="isolated-web" document={doc} onSave={v=>{localStorage.setItem(key,JSON.stringify(v));setDoc(v)}}/></CutTimelineWeb.Provider>}
createRoot(document.getElementById('root')!).render(<Host/>)

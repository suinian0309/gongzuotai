import {useState} from 'react'
import {fillSkill,filterSkills,skillCards,skillFields} from './webSkillKit'
import './webSkillKit.css'
const cats=['全部',...new Set(skillCards.map(c=>c.category))]
export function WebSkillLibrary({onUse}:{onUse:(x:string)=>void}){
 const [category,cat]=useState('全部'),[keyword,find]=useState(''),[focus,select]=useState(skillCards[0].id),[forms,save]=useState<Record<string,Record<string,string>>>({}),[notice,note]=useState('')
 const list=filterSkills(keyword,category),selection=list.find(c=>c.id===focus)||list[0]
 const form=selection?forms[selection.id]||{}:{},ready=selection?fillSkill(selection,form):undefined
 return <section className="kw-section kw-kit"><small>WORKFLOW SKILLS</small><h1>创作技能库</h1><p>挑一张工作卡，填入你已确认的信息，预览后再送到创作台。不自动调用模型或上传内容。</p>
 <label>搜索技能<input type="search" value={keyword} onChange={e=>{find(e.target.value);note('')}} placeholder="例如：分镜、产品、交付"/></label>
 <nav aria-label="技能分类">{cats.map(x=><button key={x} aria-pressed={category===x} onClick={()=>{cat(x);note('')}}>{x}</button>)}</nav>
 {!list.length?<div role="status">没有找到符合条件的工作卡。<button onClick={()=>{cat('全部');find('')}}>清除筛选</button></div>:
 <div className="kw-kit-layout"><div className="kw-kit-grid">{list.map(c=><button key={c.id} aria-pressed={selection.id===c.id} onClick={()=>{select(c.id);note('')}}><small>{c.category} · {c.target==='text'?'文字':'画面'}</small><b>{c.title}</b><span>{c.source}</span></button>)}</div>
 <article><small>准备工作卡 · {selection.source}</small><h2>{selection.title}</h2>{skillFields(selection.body).map(k=><label key={k}>{k}<input maxLength={420} autoComplete="off" value={form[k]||''} onChange={e=>{const value=e.target.value;save(prev=>({...prev,[selection.id]:{...prev[selection.id],[k]:value}}));note('')}}/></label>)}<h3>提示词预览</h3><p className="kw-kit-preview">{ready?.text}</p>
 <button className="kw-primary" disabled={!ready?.valid} onClick={()=>{if(ready?.valid)onUse(ready.text)}}>带到创作台编辑</button>
 <button disabled={!Object.values(form).some(Boolean)} onClick={()=>{save(prev=>({...prev,[selection.id]:{}}));note('仅清除了本张卡的填写内容')}}>清空本卡</button><p aria-live="polite">{notice||((ready?.missing.length||0)>0?'待填写：'+ready!.missing.join('、'):'已就绪，仍可在创作台修改。')}</p></article></div>}</section>
}
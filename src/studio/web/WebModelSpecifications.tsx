import {comparisonPrice,displayModelId,frameSupport,kindNames,modelReferenceCount,modelSpecDuration,type WebModel} from './webCreatorModel'

/** Visual-only facts. Display source values, never infer capability from an ID
 * or treat a historical price as a submission permit. */
export default function WebModelSpecifications({model:m,compare=false}:{model:WebModel;compare?:boolean}){
 const q=m.observedQuote,observed=m.specObservedAt
 return <dl className="kc-wc-model-specs">
  <div><dt>模型 ID</dt><dd><code>{displayModelId(m)}</code></dd></div>
  <div><dt>{m.groupId?'授权分组':'厂商 / 系列'}</dt><dd>{m.vendor}{m.groupId?' · #'+m.groupId:''}</dd></div>
  {m.groupId&&<div><dt>厂商</dt><dd>{m.manufacturer||'本站未提供'}</dd></div>}
  {compare&&<><div><dt>类型</dt><dd>{kindNames[m.kind]}</dd></div><div><dt>来源</dt><dd>{m.evidence==='demo'?'本机演示':'本站只读目录'}</dd></div><div><dt>调用权限</dt><dd>{m.invokable?'可进入确认':'仅浏览 / 核对'}</dd></div></>}
  <div><dt>参考图</dt><dd>{modelReferenceCount(m)}</dd></div>
  <div><dt>首帧 / 尾帧</dt><dd>{frameSupport(m.inputLimits?.startFrame)} / {frameSupport(m.inputLimits?.endFrame)}</dd></div>
  <div><dt>音频 / 视频参考</dt><dd>{frameSupport(m.inputLimits?.audioReference)} / {frameSupport(m.inputLimits?.videoReference)}</dd></div>
  <div><dt>画面比例</dt><dd>{m.ratios.join(' / ')||'未提供'}</dd></div>
  <div><dt>时长</dt><dd>{modelSpecDuration(m)}</dd></div>
  <div><dt>分辨率</dt><dd>{m.resolutions.join(' / ')||'未提供'}</dd></div>
  <div><dt>{m.evidence==='demo'?'演示参考价':q?'最近售价快照':'目录参考价'}</dt><dd>{comparisonPrice(m)||'尚未核对'}{q&&<small className="kc-wc-spec-time">{q.seconds} 秒 · {q.resolution} · {q.quotedAt}<br/>比较快照，非锁价</small>}</dd></div>
  <div><dt>近 12h</dt><dd>暂无有效样本</dd></div>
  {observed&&<div><dt>规格实读</dt><dd><small className="kc-wc-spec-time">{observed}</small></dd></div>}
 </dl>
}

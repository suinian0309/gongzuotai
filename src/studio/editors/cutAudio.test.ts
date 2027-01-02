import {describe,expect,it} from 'vitest'
import {audioIssues,initialAudioLane,readCutAudio,replaceAudioLane,type CutAudioSource} from './cutAudio'
import {blankCut,readCutTrack,reviewManifest} from './cutTimeline'
import {localAudioPlan} from './cutAudioRender'
const source:CutAudioSource={name:'local.wav',bytes:100,digest:'a'.repeat(64),durationMs:2000}
const voice={...initialAudioLane('voice',source,1000),inMs:300,atMs:200,durationMs:500,gain:70}
const ambient={...initialAudioLane('ambient',source,1000,voice),gain:30}
describe('manual local audio',()=>{
 it('preserves a two-lane metadata-only contract and rejects malformed source references',()=>{
  expect(readCutTrack({...blankCut(),audio:[voice,ambient]})?.audio).toEqual([voice,ambient])
  expect(readCutAudio([{...voice,source:{...source,digest:'https://unknown.invalid'}}])).toEqual([])
  expect(readCutAudio([voice,voice])).toEqual([voice])
  expect(replaceAudioLane([ambient,voice],{...voice,gain:20})).toEqual([{...voice,gain:20},ambient])
  const manifest=reviewManifest([{id:'1',title:'测试',seconds:1,cutTrack:{...blankCut(),audio:[voice]}}])
  expect(manifest.audio).toBe('local_manual_dual_lane')
  expect(manifest.shots[0].audio).toEqual([voice])
 })
 it('rejects out-of-range synchronization and unsafe combined gain',()=>{
  expect(audioIssues([voice,ambient],1000)).toEqual([])
  expect(audioIssues([{...voice,inMs:1800},ambient],1000)).toContain('配音裁切超出原音频')
  expect(audioIssues([{...voice,atMs:900},ambient],1000)).toContain('配音超出镜头范围')
  expect(audioIssues([voice,{...ambient,gain:31}],1000)).toContain('重叠的两轨音量和不得超过 100%，以防混音过载')
  expect(()=>localAudioPlan([{id:'1',title:'测试',seconds:1,cutTrack:{...blankCut(),audio:[voice]}}],new Map())).toThrow('重新选择配音')
  expect(localAudioPlan([{id:'1',title:'测试',seconds:1,cutTrack:{...blankCut(),audio:[{...voice,gain:0}]}}],new Map())).toEqual([])
 })
})

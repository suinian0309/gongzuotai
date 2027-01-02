import {describe,it,expect} from 'vitest'
import {makeReview,type DemoModel} from './webRehearsal'
import {readWebRoute} from './webRoutes'
const m:DemoModel={id:'sample',label:'明确演示',kind:'video',evidence:'demo',invokable:true,durations:[5],ratios:['16:9'],resolutions:['720p'],billing:{amount:1.2,unit:'演示单位',basis:'second'}}
const d={modelId:'sample',prompt:'  原创测试  ',ratio:'16:9',resolution:'720p',seconds:5}
const id='eee88888-eeee-4eee-8eee-eeeeeeeeeeee'
describe('bounded local-only review',()=>{it('refuses any gateway, no-price or unsupported spec',()=>{for(const bad of [undefined,{...m,evidence:'gateway' as const},{...m,invokable:false},{...m,billing:undefined}])expect(()=>makeReview(d,bad,1,id)).toThrow();expect(()=>makeReview({...d,seconds:30},m,1,id)).toThrow()});it('shows item or second basis and expires quotes; no model or network IO',()=>{expect(makeReview(d,m,1,id)).toMatchObject({id,total:6,expiresAt:180001});expect(makeReview(d,{...m,billing:{...m.billing!,basis:'item'}},1,id).total).toBe(1.2);expect(()=>makeReview({...d,prompt:'x'.repeat(2001)},m,1,id)).toThrow()});it('accepts only known local navigation',()=>{expect(readWebRoute('#/models')).toBe('models');expect(readWebRoute('#/https://else.invalid')).toBe('home')})})

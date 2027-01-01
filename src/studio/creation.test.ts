import {describe,it,expect} from 'vitest'
import {defaultVideo,videoBody,imageBody} from './creation'
describe('shared creation settings',()=>{
 const model='wan3.0-video'
 const options={seconds:'10',ratio:'9:16',resolution:'720p',audio:'off'}
 it('keeps the legacy payload by default',()=>expect(videoBody(model,'p',defaultVideo)).toEqual({model,prompt:'p'}))
 it('sends only compatible parameters',()=>expect(videoBody('other','p',options)).toEqual({model:'other',prompt:'p'}))
 it('preserves explicit silence',()=>expect(videoBody(model,'p',options)).toEqual({model,prompt:'p',seconds:10,aspect_ratio:'9:16',resolution:'720p',audio:false}))
 it.each(['1','31','5.5','-1'])('rejects invalid seconds %s',seconds=>expect(()=>videoBody(model,'p',{...options,seconds})).toThrow())
 it('does not transfer quality to other models',()=>{
   expect(imageBody('other','p','1024x1024','high')).not.toHaveProperty('quality')
   expect(imageBody('gpt-image-1','p','1024x1024','high')).toMatchObject({n:1,quality:'high'})
 })
})

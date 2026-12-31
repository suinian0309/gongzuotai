import {describe,it,expect} from 'vitest'
import { getAccountPlatformCapability, validatePlatformAccountCallback } from './accountPlatform'
import { STUDIO_OAUTH_CLIENT, STUDIO_OAUTH_CALLBACK, validateAccountConfig } from './accountProtocol'
const approved={nativeLoopbackBridge:true,candidateDeployed:true,desktopClientRegistered:true}
const cfg=validateAccountConfig({issuer:'https://stage.example.test',clientId:STUDIO_OAUTH_CLIENT,redirectUri:STUDIO_OAUTH_CALLBACK,scopes:['profile']})
const state='s'.repeat(43)
const callback=STUDIO_OAUTH_CALLBACK+'?code=ac_fixture&state='+state
describe('current native account capability gate',()=>{
 it('Android is always disabled under desktop-only contract irrespective of host flags',()=>{
  expect(getAccountPlatformCapability('android')).toMatchObject({status:'unsupported',canStartLogin:false})
  expect(getAccountPlatformCapability('android',approved)).not.toHaveProperty('callbackUri')
  expect(()=>validatePlatformAccountCallback('android',approved,cfg,callback,state)).toThrow()
 })
 it('web remains disabled rather than broadening desktop credentials',()=>{
  expect(getAccountPlatformCapability('web',approved)).toMatchObject({status:'unsupported',canStartLogin:false})
 })
 it('no implicit Windows or DSH capability before native host and site confirmation',()=>{
  for(const platform of ['windows','dsh'] as const){
   expect(getAccountPlatformCapability(platform)).toMatchObject({status:'unsupported',canStartLogin:false})
   expect(getAccountPlatformCapability(platform,{nativeLoopbackBridge:true})).toMatchObject({status:'pending_deployment',canStartLogin:false})
   expect(getAccountPlatformCapability(platform,{nativeLoopbackBridge:true,candidateDeployed:true})).toMatchObject({status:'pending_deployment',canStartLogin:false})
   expect(getAccountPlatformCapability(platform,approved)).toMatchObject({status:'ready',canStartLogin:true,callbackUri:STUDIO_OAUTH_CALLBACK})
  }
 })
 it('ready desktop accepts exact loopback and matching random state only',()=>{
  expect(validatePlatformAccountCallback('windows',approved,cfg,callback,state)).toBe('ac_fixture')
  expect(()=>validatePlatformAccountCallback('dsh',approved,cfg,callback.replace('48151','48152'),state)).toThrow()
  expect(()=>validatePlatformAccountCallback('windows',approved,cfg,callback,'x'.repeat(43))).toThrow()
  expect(()=>validatePlatformAccountCallback('windows',{nativeLoopbackBridge:true},cfg,callback,state)).toThrow()
 })
})

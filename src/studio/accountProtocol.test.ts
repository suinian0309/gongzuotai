import { describe, expect, it } from 'vitest'
import { ACCOUNT_SCOPES, STUDIO_OAUTH_CALLBACK, STUDIO_OAUTH_CLIENT, validateAccountConfig, buildAuthorizeUrl, validateAccountCallback, buildCodeForm, buildRefreshForm, buildRevokeForm, parseAccountTokens, parseAccountIdentity, parseAccountUsage, parseAccountModels, accountResourceHeaders } from './accountProtocol'
const config = validateAccountConfig({ issuer: 'https://stage.example.test', clientId: STUDIO_OAUTH_CLIENT, redirectUri: STUDIO_OAUTH_CALLBACK, scopes: ACCOUNT_SCOPES })
const state='s'.repeat(43), challenge='c'.repeat(43), verifier='v'.repeat(43)
const access='aat.'+'a'.repeat(43), refresh='art_'+'r'.repeat(43)
const envelope=(data:unknown)=>({code:0,message:'ok',data})
const me={status:'active',client_id:config.clientId,issuer:config.issuer,sub:'u_1',name:'Synthetic User',gateway_origin:config.issuer,default_model:'synthetic-model',protocol:'openai_responses',group_id:3,extra_group_ids:[5,7]}
describe('desktop account contract (candidate source; no live traffic)',()=>{
 it('requires explicit HTTPS origin and exact native client/callback',()=>{
  for(const issuer of ['http://stage.example.test','https://stage.example.test/','https://u@stage.example.test','https://stage.example.test/a','https://stage.example.test?x=1']) expect(()=>validateAccountConfig({...config,issuer})).toThrow()
  expect(()=>validateAccountConfig({...config,redirectUri:'http://localhost:48151/oauth/callback'})).toThrow()
  expect(()=>validateAccountConfig({...config,clientId:'other'})).toThrow()
  expect(()=>validateAccountConfig({...config,scopes:['profile','profile']})).toThrow()
 })
 it('builds only authorization code plus S256 PKCE, never client secret',()=>{
  const url=new URL(buildAuthorizeUrl(config,state,challenge))
  expect(url.origin).toBe(config.issuer)
  expect(url.pathname).toBe('/app-oauth/authorize')
  expect(url.searchParams.get('response_type')).toBe('code')
  expect(url.searchParams.get('code_challenge_method')).toBe('S256')
  expect(url.searchParams.get('state')).toBe(state)
  expect(url.searchParams.has('client_secret')).toBe(false)
 })
 it('accepts exact loopback response and rejects malformed, wrong state or duplicate values',()=>{
  const response=STUDIO_OAUTH_CALLBACK+'?code=ac_synthetic&state='+state
  expect(validateAccountCallback(config,response,state)).toBe('ac_synthetic')
  for(const raw of [response+'&state='+state,response+'&code=duplicate',response+'&x=y',response+'#bad',response.replace('127.0.0.1','localhost'),response.replace('48151','48152'),STUDIO_OAUTH_CALLBACK+'?error=access_denied&state='+state]) expect(()=>validateAccountCallback(config,raw,state)).toThrow()
  expect(()=>validateAccountCallback(config,response,'x'.repeat(43))).toThrow()
 })
 it('builds token/refresh/revoke forms without a Basic secret or extraneous fields',()=>{
  expect(Object.fromEntries(buildCodeForm(config,'ac_synthetic',verifier))).toEqual({client_id:'gongzuotai',grant_type:'authorization_code',code:'ac_synthetic',redirect_uri:STUDIO_OAUTH_CALLBACK,code_verifier:verifier})
  expect(Object.fromEntries(buildRefreshForm(config,refresh))).toEqual({client_id:'gongzuotai',grant_type:'refresh_token',refresh_token:refresh})
  expect(Object.fromEntries(buildRevokeForm(config,access))).toEqual({client_id:'gongzuotai',token:access})
  expect(()=>buildRefreshForm({...config,scopes:['profile']},refresh)).toThrow()
  expect(()=>buildCodeForm(config,'x','short')).toThrow()
 })
 it('validates rotating token response, lifetime and granted scopes without exposing values in errors',()=>{
  const raw={access_token:access,refresh_token:refresh,scope:ACCOUNT_SCOPES.join(' '),token_type:'Bearer',expires_in:900}
  expect(parseAccountTokens(raw,ACCOUNT_SCOPES)).toEqual({accessToken:access,refreshToken:refresh,expiresIn:900,scopes:[...ACCOUNT_SCOPES]})
  expect(()=>parseAccountTokens({...raw,expires_in:901})).toThrow()
  expect(()=>parseAccountTokens({...raw,refresh_token:undefined})).toThrow()
  expect(()=>parseAccountTokens({...raw,scope:'profile',refresh_token:undefined},ACCOUNT_SCOPES)).toThrow()
  expect(()=>parseAccountTokens({...raw,access_token:'invalid-value'})).not.toThrowError(/invalid-value/)
 })
 it('validates identity boundary and only permits selected authorized groups',()=>{
  const identity=parseAccountIdentity(envelope(me),config)
  expect(identity.extraGroupIds).toEqual([5,7])
  expect(accountResourceHeaders(access,identity,5)).toEqual({Authorization:'Bearer '+access,'X-KejiCode-Group':'5'})
  expect(()=>accountResourceHeaders(access,identity,4)).toThrow()
  expect(()=>parseAccountIdentity(envelope({...me,issuer:'https://other.example.test'}),config)).toThrow()
  expect(()=>parseAccountIdentity(envelope({...me,gateway_origin:'https://other.example.test'}),config)).toThrow()
  expect(()=>parseAccountIdentity(envelope({...me,client_id:'other'}),config)).toThrow()
  expect(()=>parseAccountIdentity(envelope({...me,status:'disabled'}),config)).toThrow()
 })
 it('preserves wallet decimal string exactly and permits missing balance scope',()=>{
  const raw=envelope({currency:'USD',billing_mode:'wallet',balance:'8.000000000123456789',app_actual_cost:'1.0000',requests:0})
  expect(parseAccountUsage(raw)).toEqual({currency:'USD',billingMode:'wallet',balance:'8.000000000123456789',appActualCost:'1.0000',requests:0})
  expect(parseAccountUsage(envelope({currency:'USD',billing_mode:'wallet',requests:2})).balance).toBeUndefined()
  expect(()=>parseAccountUsage(envelope({currency:'USD',billing_mode:'wallet',balance:8}))).toThrow()
 })
 it('keeps subscription null balance instead of fabricating a wallet amount',()=>{
  const subscription={id:1,group_id:3,starts_at:'2026-12-01T00:00:00Z',expires_at:'2027-01-01T00:00:00Z',daily_limit:1,weekly_limit:null,monthly_limit:'10.000'}
  const result=parseAccountUsage(envelope({currency:'USD',billing_mode:'subscription',balance:null,subscription}))
  expect(result.balance).toBeNull()
  expect(result.subscription?.monthlyLimit).toBe('10.000')
  expect(()=>parseAccountUsage(envelope({currency:'USD',billing_mode:'subscription',balance:'0',subscription}))).toThrow()
 })
 it('accepts only normal model list and preserves the protocol hints',()=>{
  expect(parseAccountModels({object:'list',data:[{id:'synthetic-model',protocol:'openai_responses'}]})).toEqual([{id:'synthetic-model',protocol:'openai_responses'}])
  expect(()=>parseAccountModels({object:'list',data:[{id:'same'},{id:'same'}]})).toThrow()
 })
})

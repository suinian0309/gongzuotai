import { type AccountConfig, STUDIO_OAUTH_CALLBACK, validateAccountConfig, validateAccountCallback } from './accountProtocol'

/**
 * Platform capability gate for the current server contract. Android does not
 * have a registered public-client HTTPS callback yet. Merely detecting an
 * Android WebView or an installed browser is not OAuth capability evidence.
 */
export type AccountPlatform = 'windows' | 'dsh' | 'android' | 'web'
export type AccountPlatformEvidence = {
  /** Native host owns the loopback listener, PKCE transaction and tokens. */
  nativeLoopbackBridge?: boolean
  /** The operator has confirmed the specific test issuer's candidate deployment. */
  candidateDeployed?: boolean
  /** The operator has confirmed the desktop public-client registration. */
  desktopClientRegistered?: boolean
}
export type AccountPlatformCapability =
  | { status:'ready'; canStartLogin:true; platform:'windows'|'dsh'; callbackUri:string }
  | { status:'pending_deployment'; canStartLogin:false; platform:'windows'|'dsh'; callbackUri:string; reason:string }
  | { status:'unsupported'; canStartLogin:false; platform:AccountPlatform; reason:string }

export function getAccountPlatformCapability(platform: AccountPlatform, evidence: AccountPlatformEvidence = {}): AccountPlatformCapability {
  if (platform === 'android') return { platform, status:'unsupported', canStartLogin:false,
    reason:'Android 原生账号授权暂未开放：站点尚未登记并验证专属 HTTPS App Link。当前仅保留原有 API Key 模式。' }
  if (platform === 'web') return { platform, status:'unsupported', canStartLogin:false,
    reason:'网页当前未接入独立、可安全托管会话的站点授权后端。' }
  if (evidence.nativeLoopbackBridge !== true) return { platform, status:'unsupported', canStartLogin:false,
    reason:'当前宿主尚未接入原生桌面回调和账号会话。' }
  if (evidence.candidateDeployed !== true || evidence.desktopClientRegistered !== true) return {
    platform, status:'pending_deployment', canStartLogin:false, callbackUri:STUDIO_OAUTH_CALLBACK,
    reason:'桌面账号授权接口已准备；等待站点测试候选部署并登记桌面客户端。'
  }
  return { platform, status:'ready', canStartLogin:true, callbackUri:STUDIO_OAUTH_CALLBACK }
}

/**
 * Strict callback validation only for the current registered desktop protocol.
 * Caller owns random state, one-shot consumption, timeout and verifier in the host.
 * No callback URI for Android is invented or accepted here.
 */
export function validatePlatformAccountCallback(platform:AccountPlatform, evidence:AccountPlatformEvidence,
  config:AccountConfig, callback:string, expectedState:string):string {
  const capability=getAccountPlatformCapability(platform,evidence)
  if (!capability.canStartLogin) throw Error('当前平台或站点的原生账号回调尚未获准')
  const c=validateAccountConfig(config)
  if(c.redirectUri!==capability.callbackUri)throw Error('账号回调地址不匹配')
  return validateAccountCallback(c,callback,expectedState)
}

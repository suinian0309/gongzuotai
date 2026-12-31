/**
 * Pure desktop OAuth wire contract. No network, token persistence, default origin,
 * credential collection, or browser/listener management belongs in this module.
 * Contract source: Sub2API candidate/desktop-3215 (app_oauth.go, app_oauth_resources.go,
 * routes/app_oauth.go), not a claim that candidate is deployed.
 */
export const STUDIO_OAUTH_CLIENT = 'gongzuotai'
export const STUDIO_OAUTH_CALLBACK = 'http://127.0.0.1:48151/oauth/callback'
export const ACCOUNT_SCOPES = ['profile', 'models:read', 'inference:invoke', 'usage:read', 'balance:read', 'offline_access'] as const
export type AccountScope = typeof ACCOUNT_SCOPES[number] | 'email'
export type AccountConfig = { issuer: string; clientId: string; redirectUri: string; scopes: readonly AccountScope[] }
export type AccountTokens = { accessToken: string; refreshToken?: string; expiresIn: number; scopes: AccountScope[] }
export type AccountIdentity = {
  issuer: string; clientId: string; sub: string; name: string; email?: string
  gatewayOrigin?: string; defaultModel?: string; protocol?: 'openai_responses'|'anthropic_messages'
  groupId?: number; extraGroupIds: number[]
}
export type AccountUsage = {
  currency: string; billingMode: 'wallet' | 'subscription'; balance?: string | null
  appActualCost?: string; requests?: number
  subscription?: { id: number; groupId: number; startsAt: string; expiresAt: string; dailyLimit: string|number|null; weeklyLimit: string|number|null; monthlyLimit: string|number|null }
}
export type AccountModel = { id: string; protocol?: string }
type Dict = Record<string, unknown>
function fail(field: string): never { throw Error('站点账户响应或配置无效：' + field) }
function dict(x: unknown, field: string): Dict {
  if (!x || typeof x !== 'object' || Array.isArray(x)) fail(field)
  return x as Dict
}
function boundedString(x: unknown, field: string, max = 2048, allowEmpty = false): string {
  if (typeof x !== 'string' || (!allowEmpty && !x.trim()) || x.length > max || /[\u0000-\u001f\u007f]/.test(x)) fail(field)
  return x
}
function integer(x: unknown, field: string, low = 1, high = Number.MAX_SAFE_INTEGER): number {
  if (typeof x !== 'number' || !Number.isSafeInteger(x) || x < low || x > high) fail(field)
  return x
}
function canonicalIssuer(x: unknown): string {
  const value = boundedString(x, 'issuer')
  let url: URL
  try { url = new URL(value) } catch { return fail('issuer') }
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash || value !== url.origin) fail('issuer')
  return url.origin
}
const scopeSet = new Set<string>([...ACCOUNT_SCOPES, 'email'])
function uniqueScopes(x: unknown): AccountScope[] {
  if (!Array.isArray(x) || x.length === 0 || x.length > scopeSet.size || !x.every(s => typeof s === 'string' && scopeSet.has(s)) || new Set(x).size !== x.length) fail('scopes')
  return (x as AccountScope[]).slice()
}
export function validateAccountConfig(x: unknown): AccountConfig {
  const v = dict(x, 'config')
  const issuer = canonicalIssuer(v.issuer)
  if (v.clientId !== STUDIO_OAUTH_CLIENT || v.redirectUri !== STUDIO_OAUTH_CALLBACK) fail('client_id/redirect_uri')
  const scopes = uniqueScopes(v.scopes)
  if (!scopes.includes('profile')) fail('profile scope')
  return { issuer, clientId: STUDIO_OAUTH_CLIENT, redirectUri: STUDIO_OAUTH_CALLBACK, scopes }
}
function verifierString(x: unknown): string {
  if (typeof x !== 'string' || !/^[A-Za-z0-9._~-]{43,128}$/.test(x)) fail('PKCE verifier')
  return x
}
function randomState(x: unknown): string {
  if (typeof x !== 'string' || !/^[A-Za-z0-9_-]{43,128}$/.test(x)) fail('state')
  return x
}
export function buildAuthorizeUrl(config: AccountConfig, state: string, challenge: string): string {
  const c = validateAccountConfig(config)
  if (!/^[A-Za-z0-9_-]{43}$/.test(challenge)) fail('PKCE challenge')
  const q = new URLSearchParams({ response_type: 'code', client_id: c.clientId, redirect_uri: c.redirectUri,
    state: randomState(state), scope: c.scopes.join(' '), code_challenge_method: 'S256', code_challenge: challenge })
  return c.issuer + '/app-oauth/authorize?' + q
}
/** The caller must atomically consume the random state once, in memory, before exchanging. */
export function validateAccountCallback(config: AccountConfig, callback: string, expectedState: string): string {
  const c = validateAccountConfig(config)
  let u: URL
  try { u = new URL(callback) } catch { return fail('callback') }
  if (u.origin + u.pathname !== c.redirectUri || u.username || u.password || u.hash) fail('callback')
  const pairs = [...u.searchParams.keys()]
  if (new Set(pairs).size !== pairs.length || pairs.some(k => !['code','state','error'].includes(k))) fail('callback parameters')
  if (u.searchParams.get('state') !== randomState(expectedState)) fail('state')
  if (u.searchParams.has('error') || !u.searchParams.has('code')) fail('授权未完成')
  const code = boundedString(u.searchParams.get('code'),'code',512)
  if (!/^[A-Za-z0-9_.~-]+$/.test(code)) fail('code')
  return code
}
export function buildCodeForm(config: AccountConfig, code: string, verifier: string): URLSearchParams {
  const c = validateAccountConfig(config)
  if (!/^[A-Za-z0-9_.~-]{1,512}$/.test(code)) fail('code')
  return new URLSearchParams({ client_id: c.clientId, grant_type: 'authorization_code', code, redirect_uri: c.redirectUri, code_verifier: verifierString(verifier) })
}
function token(x: unknown, type: 'access'|'refresh'): string {
  const prefix = type === 'access' ? 'aat.' : 'art_'
  if (typeof x !== 'string' || !x.startsWith(prefix) || !/^[A-Za-z0-9_-]{43}$/.test(x.slice(prefix.length))) fail(type + ' token')
  return x
}
export function buildRefreshForm(config: AccountConfig, refreshToken: string): URLSearchParams {
  const c = validateAccountConfig(config)
  if (!c.scopes.includes('offline_access')) fail('offline_access')
  return new URLSearchParams({ client_id: c.clientId, grant_type: 'refresh_token', refresh_token: token(refreshToken, 'refresh') })
}
export function buildRevokeForm(config: AccountConfig, value: string): URLSearchParams {
  const c = validateAccountConfig(config)
  return new URLSearchParams({ client_id: c.clientId, token: value.startsWith('aat.') ? token(value,'access') : token(value,'refresh') })
}
export function parseAccountTokens(raw: unknown, requiredScopes: readonly AccountScope[] = ['profile']): AccountTokens {
  const v = dict(raw,'tokens')
  if (v.token_type !== 'Bearer') fail('token_type')
  const scopes = uniqueScopes(boundedString(v.scope,'scope',512).split(' '))
  if (!requiredScopes.every(s => scopes.includes(s))) fail('required scopes')
  const result: AccountTokens = { accessToken: token(v.access_token,'access'), expiresIn: integer(v.expires_in,'expires_in',1,900), scopes }
  if (scopes.includes('offline_access')) result.refreshToken = token(v.refresh_token,'refresh')
  else if (v.refresh_token !== undefined) fail('unexpected refresh_token')
  return result
}
function data(raw: unknown, field: string): Dict {
  const v = dict(raw,field)
  if (v.code !== 0) fail(field)
  return dict(v.data,field + '.data')
}
export function parseAccountIdentity(raw: unknown, config: AccountConfig): AccountIdentity {
  const c = validateAccountConfig(config)
  const v = data(raw,'me')
  if (v.status !== 'active' || v.issuer !== c.issuer || v.client_id !== c.clientId) fail('account identity')
  const sub = boundedString(v.sub,'sub',128)
  if (!/^u_[1-9][0-9]*$/.test(sub)) fail('sub')
  const result: AccountIdentity = { issuer: c.issuer, clientId: c.clientId, sub, name: boundedString(v.name,'name',256,true), extraGroupIds: [] }
  if (v.email !== undefined) result.email = boundedString(v.email,'email',320)
  if (v.gateway_origin !== undefined) {
    if (v.gateway_origin !== c.issuer) fail('gateway_origin')
    result.gatewayOrigin = c.issuer
  }
  if (v.protocol !== undefined) {
    if (v.protocol !== 'openai_responses' && v.protocol !== 'anthropic_messages') fail('protocol')
    result.protocol = v.protocol
  }
  if (v.default_model !== undefined) result.defaultModel = boundedString(v.default_model,'default_model',256,true)
  if (v.group_id !== undefined) result.groupId = integer(v.group_id,'group_id')
  if (v.extra_group_ids != null) {
    if (!Array.isArray(v.extra_group_ids) || v.extra_group_ids.length > 128 || result.groupId === undefined) fail('extra_group_ids')
    const ids = v.extra_group_ids.map(id => integer(id,'extra_group_ids'))
    if (new Set(ids).size !== ids.length || ids.includes(result.groupId!)) fail('extra_group_ids')
    result.extraGroupIds = ids
  }
  return result
}
function decimal(x: unknown, field: string): string {
  if (typeof x !== 'string' || x.length > 128 || !/^-?[0-9]+(?:\.[0-9]+)?$/.test(x)) fail(field)
  return x
}
function optionalLimit(x: unknown, field: string): string|number|null {
  if (x == null) return null
  if (typeof x === 'number' && Number.isFinite(x) && x >= 0) return x
  return decimal(x,field)
}
function dateString(x: unknown, field: string): string {
  const s = boundedString(x,field,64)
  if (!Number.isFinite(Date.parse(s))) fail(field)
  return s
}
export function parseAccountUsage(raw: unknown): AccountUsage {
  const v = data(raw,'usage')
  if (v.billing_mode !== 'wallet' && v.billing_mode !== 'subscription') fail('billing_mode')
  const currency = boundedString(v.currency,'currency',12)
  if (!/^[A-Z]{3}$/.test(currency)) fail('currency')
  const result: AccountUsage = { currency, billingMode: v.billing_mode }
  if (v.app_actual_cost !== undefined) result.appActualCost = decimal(v.app_actual_cost,'app_actual_cost')
  if (v.requests !== undefined) result.requests = integer(v.requests,'requests',0)
  if (v.balance !== undefined) {
    if (v.billing_mode === 'subscription') { if (v.balance !== null) fail('subscription balance'); result.balance = null }
    else result.balance = decimal(v.balance,'balance')
  }
  if (v.subscription !== undefined) {
    if (v.billing_mode !== 'subscription' || result.balance !== null) fail('subscription')
    const s = dict(v.subscription,'subscription')
    const startsAt = dateString(s.starts_at,'starts_at')
    const expiresAt = dateString(s.expires_at,'expires_at')
    if (Date.parse(startsAt) >= Date.parse(expiresAt)) fail('subscription dates')
    result.subscription = { id: integer(s.id,'subscription.id'), groupId: integer(s.group_id,'subscription.group_id'), startsAt, expiresAt,
      dailyLimit: optionalLimit(s.daily_limit,'daily_limit'), weeklyLimit: optionalLimit(s.weekly_limit,'weekly_limit'), monthlyLimit: optionalLimit(s.monthly_limit,'monthly_limit') }
  }
  return result
}
export function parseAccountModels(raw: unknown): AccountModel[] {
  const v = dict(raw,'models')
  if (v.object !== 'list' || !Array.isArray(v.data) || v.data.length > 5000) fail('models')
  const seen = new Set<string>()
  return v.data.map(x => {
    const m = dict(x,'model')
    const id = boundedString(m.id,'model.id',256)
    if (seen.has(id)) fail('duplicate model')
    seen.add(id)
    return m.protocol === undefined ? { id } : { id, protocol: boundedString(m.protocol,'model.protocol',128) }
  })
}
export function accountResourceHeaders(accessToken: string, identity?: AccountIdentity, groupId?: number): Record<string,string> {
  const headers: Record<string,string> = { Authorization: 'Bearer ' + token(accessToken,'access') }
  if (groupId !== undefined) {
    integer(groupId,'group_id')
    if (!identity || (identity.groupId !== groupId && !identity.extraGroupIds.includes(groupId))) fail('unauthorized group')
    headers['X-KejiCode-Group'] = String(groupId)
  }
  return headers
}

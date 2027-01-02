# Web 工作台第一方只读账户入口（联调候选）

这不是新登录系统，也不是已上线的 Web OAuth。当前本机 Web 预览默认没有注册会话适配器，明确返回 HTTP 501；不会复用桌面 Token、默认 Key、假账号或匿名余额。主站 A、B 均未调用或部署。

## 浏览器

唯一入口：GET /studio/api/session/profile，无查询参数和请求体；同源 credentials，no-store，redirect:error，Accept: application/json。浏览器不会读取 Cookie 值、Key、OAuth Token 或 Web Storage，不会向返回的 URL 发请求、不自动重试。现有应用负责已批准 Web 登录与会话；本模块只消费已建立的同源授权。

`loadWebAccountProfile(signal?)`（`src/studio/web/webAccountClient.ts`）返回 `{status, snapshot?}`。调用者必须在刷新开始、离开个人中心、退出登录或更换会话时清除旧 snapshot、停止/撤销旧请求；仅使用当前请求的结果。

- ready：已授权且未过期的投影，snapshot 可直接传入 WebProfileDesk。
- signed-out / expired：现有会话未登录或过期，不带任何账户数据；若已确认站点可带相应非账户 snapshot。
- unavailable：501 或不存在的端点，无部署时不能假装有账户。
- offline / network-error / service-error / invalid-response / aborted：分别为浏览器离线、网络/超时错误、服务拒绝/错误、响应格式异常、调用者取消。均不带账户 snapshot。

响应（以下全部为合成合同示例，不是实际站点数据）：

    {"version":1,"state":"signed-in","environment":"b-test","fetchedAt":"2027-01-02T06:00:00Z","account":{"signedIn":true,"expiresAt":1798870200000,"name":"Fixture","currency":"USD","billingMode":"wallet","balance":"10.0001","requests":0,"appActualCost":"0.0"}}

字段未返回即未知。货币按原十进制字符串显示，不转浮点；订阅余额必须 null，不推算现金余额。当前入口**不提供订单列表或真实任务回执**，不能把 profile 读取成功理解为媒体生成、报价或上游调用权限。HTTP 401 仅允许 signed-out 或 expired 状态；HTTP 501 unavailable。其他服务错误不含账号或内部异常。

## 服务端接入合同

`studio/web-account-routes.cjs` 导出 `createWebAccountRoutes({origin,sites,adapter,timeoutMs?})`。在现有第一方站点内挂载最窄 `/studio/api/session/` 前缀，仅 `profile` GET 可读。origin 必须是明确的 HTTPS 应用 origin（本机开发仅 127.0.0.1），必须保留原 Host，不信任转发身份头；拒绝跨源 Fetch Metadata、Origin、Authorization、用户/租户/组选择头、URL 参数和非 GET。不会新增 CORS 或 debug 认证路由。

部署时由已经可信的会话服务在服务器内显式注入：

- sites: 注册配置数组，每项 `{environment, region, tenantId, issuer, clientId}`。issuer 为已批准 HTTPS origin，Web client 必须已完成登记和回调验收，不能用桌面专属授权绕过 Web 登录。
- adapter.resolveSession(req,{signal}): 只解析既有应用会话（本模块不解析 Cookie、不接触凭据）。结果 `{state:'signed-out'|'expired'|'unavailable'}` 或 `{state:'authenticated',binding}`。binding 包含上述站点属性及 `sessionRef,generation,subject,expiresAt,scopes,groupId?,allowedGroupIds?`。sessionRef/generation 仅内部非凭据身份标记；subject 按候选账户协议 `u_...`。不得从 x-user、URL、匿名信息或请求参数构造 binding。
- adapter.readProfile(binding,{signal}): 用**同一已认证、未过期会话**的已登记应用访问授权/账户服务，返回 `{binding,me,usage?}`。binding 必须完整一致；me、usage 为候选 `/api/v1/app-oauth/me`、`/api/v1/app-oauth/usage` 的 `{code:0,data:{...}}` 合同数据。me 的 active/issuer/client_id/sub 必须与 binding 一致，组如有返回亦须匹配；usage 如有身份/组选定字段也必须匹配。余额只使用 balance:read，应用用量只使用 usage:read，必须有 profile；订阅组须严格绑定。provider 只读、尊重 signal、不发送任何模型/媒体生成、报价试单或上游探测请求。无需也不得把 access token、refresh token、cookie、密码或内部 Key 放入返回值、浏览器 URL、日志。
- adapter.isSessionCurrent(binding,{signal}): 从既有**实时会话权威**核对同 region/tenant/issuer/client/subject/组/scopes 与 exact session generation、有效期；不得仅返回请求开始时缓存的 true。读取前与响应前均重新核对，退出、替换、过期中的迟到响应必须拒绝。统一登录服务负责已有登录、会话轮换、撤销、HttpOnly/Secure 等策略；本入口不创建第二套会话或登录。

返回值只由投影生成，不原样透传 provider 数据。region、tenantId、subject、groups、sessionRef、scopes、email、原始账务字段、凭据均不在浏览器响应中。站点、会话、用户、分组之间不自动切换或复用。所有响应 no-store、same-origin resource policy、nosniff，不返回 Set-Cookie。未注入 adapter 一律 501；运行时不从环境变量寻找凭证、登录地址或动态 debug provider。

依据：候选 Sub2API docs/studio-api-contract.md、Studio accountProtocol.ts、已知桌面 profile/usage 精确金额语义。候选 Web OAuth 尚未认证，真实 B 站对接必须在用户授权和已登记 Web origin 后单独验证。

## 验证命令（全部本机合成）

- `node --test studio/tests/web-account-routes.test.cjs`：真实 localhost HTTP 两个独立合成会话的身份和金额隔离、匿名拒绝、退出/过期、请求中撤销、跨域/选择头拒绝、scope 限制、错误绑定/组/账户失败、超时。测试连接上下文仅是 fixture，不是生产会话实现。
- `pnpm exec vitest run src/studio/web/webAccountClient.test.ts`：固定同源请求、allowlist、未知/过期/网络/服务状态、64 KiB 响应上限与取消。
- `node studio/tests/web-account-client.browser.cjs`：真实隔离 Chromium 从本机 fixture 获取精确小数快照，测试期禁止 JS 读取 Cookie 与写 Storage；撤销后的第二次请求没有账号数据。未访问外网或真实业务。

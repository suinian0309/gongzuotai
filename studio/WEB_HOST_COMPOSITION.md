# Studio HTTPS 宿主路由装配（可注入，未部署）

`studio/web-host-composition.cjs` 将真实 Web 的路由合同放到**一个**明确注册的 HTTPS 请求边界，而不是使用历史开发中转 `web-local.cjs`。没有 server.listen、反代、真实站 DNS、默认 secret、默认账号、自动同步或部署动作。离线包仍单独运行，永不启用以下宿主。

## 明确装配合同

- `createStudioWebHost()` 状态为未注册。在该 handler 内所有 /studio 命名空间请求默认 501（健康仅描述未注册，不声称生产就绪）；调用方不能把未知 API 继续交给历史 /studio/send。注册参数不全会在装配时直接拒绝，而不是悄悄启用部分服务。
- `registered-https` 只接受通过 `web-production-preflight.cjs` 的生产计划，以及明确提供的 `clientSecret`、siteFingerprint 精确匹配、version 1 / encrypted / non-synthetic 的已独立审查 `credentialVault`、显式 `vaultVerified`、projectStore、assetStore 和可信 `bindHost({registration,provider})` 回调。计划/凭据仅由已审核服务端宿主提供；绝不从浏览器请求、客户端 Key、环境扫描或代理身份头推断。保留示例/测试域名也不能转成 registered host。
- 装配器自己用固定已登记 confidential client、server-only secret 和确切提供的 vault 构造现有 Sub2API provider；其构造会本地校验 vault 记录可读，不发 issuer 请求。身份 authority 的持久事务、绑定和撤回必须由独立受审宿主实现，不在此替站主选生产 KMS/保险库/数据库/域名。bindHost 返回 {authority, adapter, wrapProvider, reviewed:true}；必须用收到的 provider 持久暂存 grant，commit 时调用其 bindGrant 并精确匹配当前世代，撤销时先 retireGrant 并保证失败进入持久清理待办。wrapProvider 包装的是该同一 server provider，任何原始 token、secret、grant ref 均不能进入路由响应或日志。reviewed / vaultVerified 是宿主显式的实际外部审查声明，不是本模块独立证明安全。
- 同一份共享可信 session adapter 必须具备 resolveSession、isSessionCurrent、readProfile、readCatalog、authorizeProjects、authorizeAssets。OAuth 基础只读 scope **不会**自行给媒体目录、报价、原任务回执或项目/素材权限；当前 provider 的三 scope 与后续目录权限需要分别经过授权并精确绑定世代，任何错误/已撤销/跨租户应默认拒绝。工程/素材采用各自存储和独立授权；保留 canvas/传统工坊的原 family 合同。
- handler 必须先于静态资源/其他处理器运行，只有不属于 /studio 命名空间才返回 false。调用方对静态资源使用明确白名单，不能把未知 API 回退到页面或旧 relay。已装配时精确核对 `req.socket.encrypted`、`Host` 与登记 origin，拒绝 Authorization/API Key 或伪造身份头；从未信任 X-Forwarded-Proto/Host 等代理头来伪造 TLS 或账户。生产如果经过边缘代理，必须独立审核后台实际 HTTPS 传输和 Host 保持，不可绕开本合同。
- 统一挂载 identity（真实 OAuth 回跳/退出）、session profile、现有只读目录/规格/售价/原操作回执、私有 SQLite 等工程/素材路由。在同一 HTTPS host 中，旧 /studio/send、任何未登记 API、媒体/对话 synthetic lab、真实媒体生成/订单/支付均 501；没有“默认演示”返回假真实账务。健康会说明 registered mode 和 productionReady=false，永远不把配置存在当作线上就绪。
- `synthetic-https-loopback` 为严格测试模式：登记需为显式 b-test synthetic，origin 和 issuer 均只能是有端口的不同回环 HTTPS origin，调用方提供临时测试 CA 和 site-bound synthetic encrypted vault；请求还须从/至回环地址，不能把 lab 变为公网服务。即便此模式也不挂载 synthetic media/dialogue lab（独立旧本机 fixture 不变）。生产禁止 synthetic vault、备用 CA 或保留测试域。没有自动启动测试或线上服务。

## 实际验收

`node --test studio/tests/web-host-composition.test.cjs`：先用真实本机 HTTP 验未配置封闭、生产/fixture不完整拒绝；再在两个独立本机 TLS 端口使用临时信任 CA、真实 server provider、临时随机合成 token 的 PKCE 和加密 SQLite grant vault、持久 authority、真实 SQLite 工程和资产。两个完全合成用户进行真实本机登录，示例权限由测试宿主分别授予（不是线上权限实现），读取各自余额、精确只读售价、原操作回执；基础登录/独立工程、素材、目录授权分别确认。只上传本机自制文稿及工程版本，重构宿主/打开同一隔离数据库后合法 Cookie 能重读、旧 context 拒绝、原始正文逐字节一致；另一用户即使明确获准拥有自身功能仍没有同名工程/资产或原操作记录。退出撤销不串到另一会话，两次真实本机 issuer revoke 后无活动 grant；HTTP/错误 Host/浏览器 Key 被拒，旧 relay、合成 lab、未知路径仍关闭，无未预期 issuer 或静态 fallback。Windows 的 encrypted synthetic vault 尚未获 ACL证明，因此该用例的密文TLS段按合同仅 POSIX，不用内存版/明文假称通过。

结果是本机真实 HTTP/TLS 路由与替换宿主依赖的合同证据，不是公网 HTTPS 注册、真实 B/A、生产凭据、商业模型/支付或生产持久适配器验收。上线另需用户批准的密钥/保险库/KMS/权限/存储策略，独立证明目录授权和用户隔离、实际登记及恢复、容量与监控、真实结算与回退条件。复用 WEB_CREDENTIAL_VAULT.md、WEB_OFFLINE_RELEASE.md、WEB_PRIVATE_BACKUPS.md，尤其凭据/工程/素材回退不可复活撤销/已删除数据，不创建第二现金账本。

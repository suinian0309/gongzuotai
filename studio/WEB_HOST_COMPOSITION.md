# Studio HTTPS 宿主路由装配（可注入，未部署）

studio/web-host-composition.cjs 在同一明确注册的 HTTPS 请求边界组合真实 Web 路由，而不是复用历史开发中转 web-local.cjs。没有 server.listen、反代、真实站 DNS、默认 secret、默认账号、自动同步或部署动作。离线包单独运行，永不启用注册宿主。

## 基础账户与独立目录
- createStudioWebHost() 返回未注册的封闭宿主：所有 /studio 命名空间默认 501（健康明确未注册、不声称就绪）；不完整注册直接拒绝，不悄悄启用部分服务。调用者必须先经过该 handler，只能把非 /studio 的静态请求交给明确白名单。
- registered-https 只接受通过生产预检的计划和明确 server-only clientSecret、已独立审查 siteFingerprint 精确匹配 version1/encrypted/non-synthetic vault、vaultVerified、持久 projectStore、assetStore、可信 bindHost 回调。基础账户 client 类型 web_confidential，三只读 scope profile balance:read usage:read；绝不从浏览器请求、Key、环境扫描或代理身份头推断。保留示例/测试域不能成为 registered host。
- 装配器用指定 vault 构造原 server provider；构造仅本地验证 vault 记录可读，不发 issuer 请求。bindHost 返回 authority、共享可信 adapter、wrapProvider、reviewed:true。领取grant、精确世代绑定、撤销和持久清理待办由独立审查宿主实现；不在此选择生产KMS、保险库或数据库。reviewed/vaultVerified是宿主显式审查声明，不是本模块自证。
- 目录未配置时，/studio/identity/catalog、/studio/api/session/catalog/status、groups/models/spec/quote 一律501，不落入旧三scope BFF。配置目录时生产计划另有严格非秘密 catalog.registration 与 registrationEvidence、catalogAuthority、credentialVault、credentialVaultReview、baseRetirementHookReview、revocationPlan 引用。实际装配另传 catalog {clientSecret,credentialVault,vaultVerified,bindCatalogHost}。目录必须同 origin/issuer/region/tenant/environment、独立 web_catalog_confidential client/secret、独立 catalogSiteFingerprint encrypted vault、固定 callback /studio/identity/catalog/callback、同 issuer /app-oauth/authorize、唯一明确固定组、scope profile models:read media:read media:quote。拒绝复用账户client/vault/secret、任意回调或额外scope。
- 目录 provider 用确切第二vault构造，bindCatalogHost仅收到目录/基础registration、原baseAdapter和目录provider；生产须返回受审non-synthetic identityRoutes/catalogRoutes/retireBase/retryCleanup。不能把现有合成目录权威直接用于生产。基础 bindHost 在catalog配置时须明确安装 onSessionRetired hook、声明 catalogRetirementHookBound:true；目录精确绑定原账户世代，退登/换代时退役，且每次读取前后仍须复核基础权威。持续清理待办、实际vault密钥与轮换由宿主独立审查，不自动起worker。
- TLS/Host 必须精确符合登记，应用需真实 req.socket.encrypted，拒绝Authorization/API Key和伪造身份头，不信任代理头代替身份/TLS。宿主按固定目录回调、同源本地status和四只读目录API优先路由，再处理基础账户/profile/原任务回执、独立授权工程与素材。其他catalog路径保持关闭；新目录授权不进入 profile、旧回执、通用网关或生成。旧 /studio/send、未登记API、synthetic labs、真实媒体生成/订单/支付均501。健康报告catalogRegistered及productionReady=false。
- synthetic-https-loopback仅显式b-test合成、不同回环HTTPS origin与issuer、临时信任CA、独立site-bound synthetic encrypted vault；请求本地及远端地址必须回环。即便此模式也不挂载synthetic media/dialogue lab，生产不允许synthetic vault/备用CA/保留测试域。无自动生产启动。

## 实际验收
node --test studio/tests/web-host-composition.test.cjs：真实本机HTTP未配置拒绝，生产计划错callback/client/附加scope/缺审查或复用配置拒绝；再使用两个本机真实TLS端口、真实server provider、两套临时随机token和加密SQLite vault、持久账户/目录authority及真实SQLite工程/素材。两个自制账户基础登录，目录未登记/未独立同意分别501/403，严格专用回跳和四scope再次同意，错入基础回跳不消耗正确目录尝试。精确0.12345678合成报价，本地status不请求issuer，未获任务权限的原回执保持403。撤销目录不影响基础账户、工程素材和另一用户目录；重建宿主和数据库后合法目录恢复、旧ctx409、另户404，基础撤销401及目录signed-out。两个基础token兑换/撤销、三个目录token兑换/撤销；基础catalog调用0、无未知issuer或静态fallback、无真实付费。旧relay、synthetic lab和任意未登记路径均501。Windows encrypted synthetic vault ACL未审，密文TLS证据限POSIX，不用明文或内存替代。

结果是本机真实HTTPS同宿主与独立合成目录授权实际端点证据，不等于正式公网、真实B/A凭据、生产目录登记或商业支付。真实新版Go/PostgreSQL/Gin与浏览器联合验证由独立组记录；生产还须明确批准正式域名/注册、可信authority、KMS/保险库、授权、隔离、容量、许可和恢复策略，遵循 WEB_CREDENTIAL_VAULT.md、WEB_CATALOG_IDENTITY.md、WEB_OFFLINE_RELEASE.md、WEB_PRIVATE_BACKUPS.md，不复活撤销或删除数据，不另建现金账本。

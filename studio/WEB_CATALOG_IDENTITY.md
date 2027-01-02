# Studio Web 独立目录/报价授权（`web_catalog_confidential`）

**当前仅本机合成 TLS + SQLite 与实际 Studio Web 构建，未登记/部署真实 B、A、未接真实凭据、未调用模型或付费。** 后端专组真实独立 Go/PostgreSQL/Gin 候选 2027-01-02 15:49:44 北京首轮 PASS；新版独立目录实际双产品本机浏览器/真实 PG 后验亦已通过，证据见下文。旧 `web_confidential` 的 `profile balance:read usage:read`、钱包 BFF、旧桌面 `/v1/models` 与原现金账本不改变。

## 需要本人再次授权

原账户成功登录后，如宿主明确配置独立 catalog 登记，身份页显示「单独授权目录与报价」。打开 `/studio/identity/catalog`，说明仅本地目录/规格/价格、不会创建任务/Key 或扣费；本人 POST 继续后到同一已登记 issuer 的真实授权页再次确认。新 client_id/secret、精确 `/studio/identity/catalog/callback`、`profile models:read media:read media:quote`，S256、自身独立的 state/verifier/有效期，单固定 groupId；不带 email、offline_access、inference:invoke、media:invoke、media:tasks:read，不能把旧账户登录当成目录同意。

`openSyntheticWebCatalogIdentity` 的合成宿主独立存放目录授权记录；基础身份仍由当前第一方 HttpOnly Cookie 对应的已核实账户权威提供，不发第二种会话 Cookie。开始/确认/读取均校验原 `issuer/region/tenant/client/subject/sessionRef/generation/expiry` 及原三只读 scope；目录 token 的 `/me` 必须返回同一 subject 和独立已登记 client、issuer、groupId。每一次授权产生独立目录 sessionRef/generation，绑定到该基础账户的精确 generation，过期不复活；目录有效期不超过基础账户或自身 token。错误浏览器/同用户另一会话/不同用户、旧 state/回调重放、错签发方/额外 scope/错误组均不能安装。

独立 SQLite `attempts` 与 `exchanges` 表原子单次消费，账户退出/换代 hook 立即删除对应尝试/在途 exchange/已授权记录，在 vault 标记该目录 grant cleanup；即使 hook 不可用，BFF 读取前后仍复核原账户权威，显式 cleanup 扫描校验过期和旧基础 generation。已经交换但回调因退出/变更主体拒绝时，独立 provider 立即尝试撤销并持久化失败待办。目录页明确撤销目录授权并不退出原账户，另一个浏览器的授权不受影响。独立权限缺失向目录 BFF 返回 **403**，真正的基础身份失效则 **401**，无登记 **501**。默认预览仍无登记，不创建目录 SQLite/认证、不会显示可用目录授权。另设同源私有无缓存 GET `/studio/api/session/catalog/status`，只读本地账户/授权/vault状态，不访问目录/签发方；已配置且可判定时 200 `signed-out|expired|grant-required|granted`，`expiresAt` 仅 granted，未登记 501 `unavailable`。已删除的目录记录不编造具体撤回/过期原因，统一 `grant-required`；UI 可按明确状态显示独立授权入口，不自动同意或请求目录。

## 固定上游协议和 BFF 投影

`createSub2ApiWebCatalogProvider` 单独接受 `sub2apiClientType:'web_catalog_confidential'`，已核实的独立 clientID/secret、精确 HTTPS origin/issuer/callback、单 groupId；无合规保险库真实配置时非合成 provider 拒绝构造。合成可采用 `openSyntheticEncryptedGrantVault({...,purpose:'catalog'})`，独立 `web-catalog-grants-encrypted.sqlite` 和登记/类型/组 fingerprint/测试 key，不得复用账户 vault/secret。密文生命周期、不可逆 CAS、唯一 session generation 绑定、故障撤销重试沿用已实测的 `WEB_CREDENTIAL_VAULT.md` 合同。目录授权记录不存钱包余额，不存浏览器 token/Key。

固定 issuer 上游路径（无动态发现 URL/重定向/代理/Origin/浏览器身份头；基础账户 Basic/Bearer 绝不用于目录请求）：

| 请求 | 实际候选合同 |
|---|---|
| POST `/api/v1/app-oauth/token`, `/revoke` | 独立 Basic credentials，exact code+PKCE form／仅 token revoke，三项旧账户授权不混入，无 refresh |
| GET `/api/v1/app-oauth/me` | 标准 envelope；`client_id,status:active,issuer,sub,name,group_id,default_model,protocol`；不接受 gateway_origin/extra_group_ids/binding/email/balance |
| GET `/api/v1/app-oauth/groups` | 唯一允许的 group、`model_catalog_path:'/api/v1/app-oauth/models'`、`group_header:'X-KejiCode-Group'`、media_read 与 context quote flags；必须没有 text/付费/媒体 invoke/task/create 权限 |
| GET `/api/v1/app-oauth/models` | 只读新固定本地配置模型目录；标准 envelope `data:{object:'list',data:[{id,object:'model',protocol}]}`；BFF 仅投影 ID，不请求通用 `/v1/models`、Codex manifest、真实上游或网关 |
| GET `/api/v1/app-oauth/media-specs?model=…`, `/media-quote?model=…&seconds=…&resolution=…` | 原规格/精确十进制报价合同，固定当前已授权组；BFF 顺序核对 groups → models → spec → explicit quote。`snapshot_only`、`requires_confirmation`、`submission_authorized:false`，没有报价即未知，不代替实际创建授权 |

实际 BFF 只处理 `/studio/api/session/catalog/` 下已有 groups/models/spec/quote 固定路由；专用 trusted adapter 仅为这些路由解析独立绑定，现有账户 profile/余额由原 BFF、媒体任务回执由独立权限系统处理。新 `webCatalog.modelCatalogPath` 只允许已明确声明的 `/api/v1/app-oauth/models`，旧登记默认只接受 `/v1/models`，绝不按照服务器任意返回 URL 发请求。目录 token 不得用于账户 profile、通用网关、真实创建/回执；provider 在每次目录调用前后真实读取同 issuer `/me` 校验主体/组，BFF再检查同代绑定。管理端和真实服务器未触碰。

## 核验与未验

```sh
node --test studio/tests/web-catalog-identity.test.cjs studio/tests/web-catalog-routes.test.cjs studio/tests/web-account-routes.test.cjs studio/tests/web-identity.test.cjs studio/tests/web-grant-vault.test.cjs studio/tests/sub2api-web-provider.test.cjs studio/tests/web-identity-durable.test.cjs
STUDIO_URL=https://fixture.invalid/v1 node node_modules/vite/bin/vite.js build --config studio/vite.config.ts
STUDIO_TEST_CHROMIUM=/path/to/chromium node --test studio/tests/web-catalog-identity.browser.cjs
```

同一临时 TLS issuer 模拟后端已确认线协议，两个不同 client/secret/加密 vault，两个独立 SQLite 身份权威：独立同意、无目录授权拒绝、精确模型与合成报价 `0.12345678 USD`、两种授权互不继承、故意旧模型路径/组/issuer/scope拒绝、换户/同subject第二浏览器/错回调不消费正确尝试、重启密文恢复、到期不结束账户、退出后迟到兑换拒绝、独立撤回/上游失败重试。真实实际 Studio Vite 构建，Chromium 两独立上下文(1280/390)，点击个人中心登录、单独目录同意、模型广场、带入创作台、真实规格和报价控件、确认无法生成且独立撤销仍保留个人中心；临时 NSS CA 严格 TLS、测试数据、无浏览器 token/Key、零真实模型/付费、无站外流量。生产/实际新版 B 登记、正式独立目录授权 host、正式 credential vault/KMS、跨实例/撤权监控仍须单独批准和实测；已经通过的本机真实双项目 E2E 不等于此新目录登记上线。

### 2027-01-02 北京 16:00 · 新版真实双产品浏览器及真实 PG 后验全部通过

在家庭 WSL 独立环境，后端专组以真实 Go/Gin/PostgreSQL、后端产品候选 `c028d0845e2760807e55dc93cef7f5a5fdc58c70` 及真实 B 站 Vite 前端，Studio 模型授权 UI 构建 `fa98774ebce7837dea16f6fa4bc13e24447cf4c5`（新独立 status/授权有效期界面），Studio 独立 catalog BFF `e2a3e0a7654cae46fbe70a300840f643c4b2926c`、最新真实联合 runner `ee86b9db1f00cf2fb8964119f05ea17f2ca212bf` 运行。两精确 `.test` 域名临时双 SAN CA 严格 HTTPS、进程内直连和独立 Chromium NSS，不修改系统 CA/Hosts、不忽略证书校验。

真实两位合成用户分别在 B 站实际登录页面输入其临时账号、明确点击原账户和独立目录同意（共 4 preview、4 decision，账户/目录 callback 各 2）。初次仅登录账户时浏览器实测 status `grant-required`、目录 groups 403；二次同意后实际模型广场授权状态、精确本地模型目录和实际 Creator 视频规格/报价 UI 成功读取，合成固定SKU 15 秒/720p、`3.25000000 USD / 条`，生成确认禁用。两个独立AES凭据 vault 与两provider及会话权威完整重开后，原合法账户/目录会话仍受精确绑定校验；A 单撤目录而账户仍有效、B 不受影响，之后A/B分别退出、B联动目录撤销，全部远端撤权成功。两个Chromium上下文真实截图1280×850/390×850。Node runner 8.168s退出0，无异常写入、blocked非fixture请求=0、无实际模型调用/外部流量。

后端 `TestStudioWebCatalogBrowserFixture` 59.19s PASS；实际 PostgreSQL 后验：`sessions=4, revoked=4, active=0`，两个client各2、两位用户各2、每user/client精确一份且归属正确；`keys=0, bindings=0, usage=0, video precharges=0`，两个账户余额 `25.00000000` / `7.50000000` 不变，两个实际登录 `last_login_at` 非空。后端专组保存安全摘要和纯合成截图，2027-01-02 16:00:47 北京确认私有临时 CA/keys、全部secret、PG、浏览器资料、双加密vault清理且3个fixture端口均关闭。此为实际双产品本机合成验收，不是正式 B/A 注册、部署、真实模型生成或实际计费证据。

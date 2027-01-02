# Studio Web / Sub2API confidential BFF provider（本地候选）

**基于真实 B 候选 `1617393` 的文档及 Go 实现，和 B 专组当前 `web_confidential` 合同对齐，未连真实 B、未创建真实登记、未部署 A/B。** 仓库 `suinian0309/sub2api-kejicode` 的 `docs/desktop-oauth.md`、`docs/studio-api-contract.md`，以及该提交 `backend/internal/server/routes/app_oauth.go:50–125`、`backend/internal/service/app_oauth.go:697–796`、`backend/internal/service/app_oauth_resources.go:182–242` 和 `backend/internal/pkg/response/response.go` 是现有路径/表单/响应的来源。Web 专组确认新类型使用 GroupID=0、Quota=0、AutoKey=false、无 Model/Models/ExtraGroups，只有 profile / balance:read / usage:read。旧 1617393 的 `desktop_public` 与普通机密客户端不能替代新登记；新 Go 实现的远端合并、部署和实站兼容仍需另外核对。本切片不修改现有登录 scope、账本、项目/素材或模型权限。

## 服务器接入边界

`createSub2ApiWebProvider({registration,clientSecret,timeoutMs,credentialVault,vaultVerified})` 在服务端显式构造；未给完整登记/秘密即拒绝构造。非合成登记还须独立审查的加密服务器保险库与明确 verified 配置，否则拒绝构造；本仓库不提供生产 KMS 实现。合成凭据接口见 [WEB_CREDENTIAL_VAULT.md](WEB_CREDENTIAL_VAULT.md)。保持 `web-local.cjs` 默认未登记、501，不自动读取文件、进程环境变量、浏览器表单、Cookie 或任何 client_secret 请求头。本模块不进入前端打包。宿主只有在已核实的 B Web 登记明确批准后才配置：

- registration 包含 `clientType:'web'`（Studio 主机合同）、`sub2apiClientType:'web_confidential'`（签发站登记类型）、`registrationVerified:true`、固定 HTTPS `origin`/`issuer`、`clientId`/`tenantId`/`region`/`environment`、`callback = origin + '/studio/identity/callback'`、`authorizationEndpoint = issuer + '/app-oauth/authorize'`，以及三项 scope。client secret 由独立服务器凭据保险库提供，绝不赋给浏览器或写入仓库。现有测试随机生成 mock secret，不依靠任何已配置帐号。
- 仅挂 `createWebIdentityRoutes({registration,authority,provider})` 的已登记宿主，并让原 BFF 使用同一个可信会话权威。在服务器内部，authority 使用 provider 的 opaque `grantRef` 关联第一方已登录 binding；`readProfile(binding,{grantRef,signal})` 的 grantRef **只从已核实的当前会话记录解析**，不得取自浏览器。`isGrantCurrent(grantRef,binding)` 是同步、精确 local 句柄检查，非实际 issuer 健康或远程实时撤销证明。`openSyntheticWebIdentity` 的内部 grantRef 和 `grantAvailable`、`bindGrant`、`retireGrant` 回调用于本机实验：回调原子接入只允许唯一 sessionRef/generation/有效期，退出立即禁用精确 grant 后排入撤权队列。未提供 provider 回调时继续原隔离 mock fixture 语义。实际 host 在账户投影前后仍执行现有 `isSessionCurrent` 检查。不将只读登录当成项目、素材、回执等独立权限。

## 真实协议字段与约束

| 操作 | 固定签发方路径 | 认证及参数 |
|---|---|---|
| 本人授权界面 | `/app-oauth/authorize` | 已有 identity route 的 S256、state、精确 callback、scope，由本人在浏览器确认 |
| 兑换 | POST `/api/v1/app-oauth/token` | Basic client_id:secret，URL-encoded 表单 `grant_type=authorization_code`、`code`、`redirect_uri`、`code_verifier`；无表单 client_id/client_secret、无 URL query |
| 查身份 | GET `/api/v1/app-oauth/me` | Bearer；标准 `code=0,message,data` envelope 仅 active/client_id/issuer/sub/name，无组、email、绑定或额外密钥 |
| 查钱包和应用用量 | GET `/api/v1/app-oauth/usage` | 同一 Bearer；仅 USD wallet、精确十进制 balance/app_actual_cost 和非负整数 requests；不是全站用量、不提供订阅折算 |
| 撤销会话 | POST `/api/v1/app-oauth/revoke` | 同站 Basic；表单仅 `token`，成功 `{}`；不调用管理员、用户全局或跨应用撤销 |

Token 是原始 OAuth JSON `access_token`（`aat.` + 32 随机字节 base64url）、`token_type:'Bearer'`、`expires_in`（不超过900秒）、精确三项 `scope`。不使用 offline_access 或 refresh，任何过量 scope、refresh、错误主体/issuer/client、额外组或订阅字段均 fail closed；已知有效形态但不合约的 token 尝试在同站撤销。每次 profile 读取前核对 `/me`，同一 token 取 `/usage`，读取后再次核对 `/me` 的 issuer/subject/active；原 BFF 重查本地精确 session generation 后才显示。发现真实 provider 失效时原 BFF 依据可信适配器重新检查 generation，而不是采信错误文字，立即 401；未知服务不可用则不保留旧账户资料。

传输使用 Node HTTPS、系统默认信任链校验，不接受重定向、调用方 URL、转发身份头、Origin、Cookie、跨域发现、解压/超过64KiB的响应、自动重试兑换或任意模型路径。备用 CA 仅允许 `synthetic:true` 的 loopback 测试。Basic 仅送固定 issuer 的 POST，Bearer 仅送 me/usage；不直接把令牌或上游错误回给浏览器，不记录机密、原始响应、授权 code/callback 查询串。测试中错误 issuer/redirect/scope/订阅、TLS CA 不受信任均拒绝。

## 会话与重启责任

本候选的普通本机 fixture 默认使用有界进程内 Map；新增显式、仅合成的 AES-GCM 凭据保险库可在测试 key 仍可用时恢复精确已绑定会话，只有 opaque `grantRef` 进入第一方服务端记录；不持久化明文令牌或给浏览器发送令牌。生产登记强制使用独立评审的注入保险库。本机加密 CAS 生命周期、重启、撤权失败和错 key 边界详见 [WEB_CREDENTIAL_VAULT.md](WEB_CREDENTIAL_VAULT.md)。退出/轮换/过期立即禁用本机精确 grant 并排入持久 cleanup 队列；`discard` 重复撤销幂等，已知失败重试不恢复使用。未知句柄、签发方已接受兑换但响应遗失、外部备份回滚仍需要正式上游对账/恢复策略，不能自动重发授权码。这里未实施生产 KMS、后台网络轮询、真正凭据备份和密钥轮换。

## 实证

```sh
node --test studio/tests/sub2api-web-provider.test.cjs studio/tests/web-identity.test.cjs studio/tests/web-identity-durable.test.cjs studio/tests/web-account-routes.test.cjs
```
测试使用两个真实临时 TLS server（签发方、工作台）及一处禁止访问的重定向目标，独立临时 CA 并保留证书校验。合成 code/PKCE 与协议表单严格比对，双用户各自精确余额；退出、provider 撤权失败重试、上游读取中撤销、同站身份错位、错误 issuer/scope/refresh/subscription、到期、持久 authority 重开、完整 provider 重建故障关闭、TLS 未受信任、取消已知兑换 cleanup。不涉及账户、金钱、上游模型、正式凭据或部署。B 实际 Go 新 Web client 与 Studio 的网络闭环仍须等双方合并/独立批准的隔离站测试；本地协议仿真不是部署证据。

## 联合真实 Go 候选 / Studio 本机协议 runner

B `web_confidential` 不接受 IP/localhost Web 登记，所以联合 fixture 使用保留 DNS 名称 `https://studio.fixture.test:55489` 与 `https://issuer.fixture.test:55519`，两端 TLS 证书的 SAN 覆盖相应名称，临时 CA 校验开启。**仅** `synthetic:true`、精确这两个带端口的名称且显式提供本次 CA 时，进程内固定 lookup 映射 127.0.0.1；不使用系统 DNS/hosts、不放宽外部或生产注册，不接受代理或动态地址。旧 loopback 模拟继续兼容。测试客户端使用独立 `agent:false`，不继承环境代理。

B 专组先在独立 PG/Gin 临时 fixture 注册精确回调，并在 owner-only 目录生成 `ready.json`（实际两个合成用户 JWT、该临时应用 secret、固定 URL、CA/服务端证书路径等）；不得打印、复制到云或提交配置/证书/用户数据。Studio Runner 在同一台机器的本机工作区运行：

```sh
node studio/tests/sub2api-web-live-fixture.cjs /absolute/private/ready.json
```

runner 仅接受精确预定回环端口、上述两域名、owner-only 0600 配置和私有目录。它调用实际 B fixture 的 JWT `/preview`、`/decision`（两个已认证的合成用户明确同意），然后真实 callback → Basic exchange → 既有 BFF me/usage，对比各自余额与 subject、重启本机 SQLite authority、退出隔离及真实 revoke；全部成功才写不含机密的 `done` 标记供 Go fixture 独立 PG SQL 核对余额未变、无新 Key/usage、session 失效。仅 runner/本地 DNS 自测完成不等于联合 Go 案例通过，最终证据以双方执行结果为准。

### 2027-01-02 15:22:51 北京 · 实际双项目本机验收完成

后端专组在家庭主机 WSL 的隔离环境实测：Sub2API `6ebe8ff` 实际 Go/Gin + PostgreSQL（独立临时数据），Studio `d31f68c` 联合 runner 及适配器源码（非 mock issuer）。两端 HTTPS、严格临时 CA 验证、精确 `.test` DNS 进程内回环映射；两个独立合成用户使用实际登录 JWT、实际 OAuth preview/decision 与真实 Basic/PKCE 兑换。Studio 精确读取各自钱包，重开本机 SQLite 权威后有效，分别退出、隔离访问，两次真实 issuer revoke 成功。Node runner 和后端 Go fixture 均退出 0，后端测试时长 25.54s。Go PostgreSQL 后验检查：`sessions=2, revoked=2, active=0, keys=0, usage=0`，两个合成账户余额未改变、会话归属正确。临时凭据、证书和 PG 由后端专组按 fixture 边界清理；未接实际 B/A、未访问生产用户、未请求模型或支付。该联合验收由主控协调与后端专组执行；云端协议回归 22/22 单独通过。公网正式登记、生产宿主凭据保险库/恢复和实际 B 发布仍未完成。

### 真实前端浏览器联合 runner（合成独立环境）

API runner 外，`studio/tests/sub2api-web-browser-live-fixture.cjs` 使用 B 的真实构建登录页面及授权组件、Studio 的真实 Web 构建，**两个独立的 Chromium 上下文**（1280/390）。没有注入 JWT、浏览器 token、Cookie 或 OAuth callback；实际在登录表单输入两位临时合成用户的 email/password，实际点击授权页确认并观察跳回 BFF callback；真实个人中心显示各自精确余额，重开 Studio SQLite 权威后仍可读，分别退出、确认另一用户不受影响、通过实际 issuer revoke 清理两次会话。仅浏览器测试完成才写 `done` 给 Go 端做 SQL 后验。

同一 WSL 运行真实 Go fixture（固定 `.test` 域和约定端口、临时 PG）；`ready.json` 的 users 增加临时合成 `email/password`，仍只保存在 owner-only 本地目录，由 Go fixture 生成与清理。Studio 必须以当前源码真实 Vite build，`STUDIO_URL=https://fixture.invalid/v1`；例如：

```sh
STUDIO_TEST_CHROMIUM=/absolute/private/chromium \
STUDIO_TEST_CERTUTIL=/absolute/private/certutil \
STUDIO_TEST_WEB_ROOT=/absolute/studio/.artifacts/web \
NODE_PATH=/absolute/private/node_modules \
node studio/tests/sub2api-web-browser-live-fixture.cjs /absolute/private/ready.json
```

runner 可用 `playwright-core` 或 `playwright`，不会自行下载。临时 HOME 的两个 NSS 库只导入本次 CA；证书校验开启，浏览器 DNS 精确映射两个 `.test` 名→127.0.0.1、其余域不可解析、明确禁代理；Playwright 只允许本机 origin/data/blob，记录并拦截其他请求。不修改系统证书或 hosts，未通过时只输出失败阶段，不输出任何密码、JWT、授权code、token、secret、原始页面内容或回调 URL。仅保存合成个人中心的截屏到私有 `studio-browser-evidence/` 供复核，独立浏览器资料/CA 库及 Studio 临时会话数据库在退出后删除。此 runner 与 API runner 不同时争用端口；真正前端在同机实际执行的结果另记录，绝非仅凭构建或脚本存在宣称成功。

#### 2027-01-02 15:32:43 北京 · 实际浏览器双产品验收 PASS

后端专组在家庭 WSL 隔离机用固定 portable Chromium `158.0.8127.0` / Playwright `1.58.2`、B 的真实 Vite 前端（包含 LoginView、AppAuthorization 实际 chunk）与 Go/Gin/PostgreSQL fixture、Studio 精确 `db11f9f` Vite 构建和最终 `2572082` browser runner 完成验证。NSS/NSPR/浏览器依赖仅临时私有目录解包；临时 NSS CA 双 SAN 真实 TLS、两个保留 `.test` 域进程内固定回环、显式浏览器直连并剥离子进程代理环境，不改变系统证书/hosts、不忽略证书错误。两个独立 Chromium 上下文 1280px/390px 实际在 B 登录页填写不同合成账号和点击授权同意，真实跳转 Studio callback、个人中心显示各自精确钱包余额；SQLite authority 重开仍有效，分别退出、另一会话仍可查，两次 issuer revoke 成功。Node runner 退出 0，`blocked non-fixture requests=0`。Go 后验测试 **12.35s PASS**：两个用户 `last_login_at` 均非空、独立会话归属准确；sessions=2/revoked=2/active=0/keys=0/usage=0，两个合成余额 25 / 7.50 未变。首轮 Node 也通过；Go fixture 新增 SQL 断言在 PowerShell 插值时发生语法问题，修复测试语句后用最终 runner 重新完整执行并双通过，没有修改或绕过实际认证。后端专组保留合成个人中心截图及测试日志，清理临时账号机密、CA 和 PG。此时真实双产品浏览器合成闭环已验，非公网正式 HTTPS 登记、生产凭据保险库、正式 B/A 发布或真实付费生成验收。

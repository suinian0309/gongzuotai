# Web 原操作回执：独立只读授权边界与本机 TLS 骨架

2027-01-02。基于 Studio 候选 7ee4745。**真实 Web 回执资源仍关闭；不访问实际 B/A，不开发或扩大真实授权，不登记新应用，不创建任务、Key、第二资金账本，不调用供应商、模型或支付。**

## 已核实真实服务端合同（不是 Web 开放能力）

读取实际 Sub2API 候选 `1617393cc09775fd0143eb095f57628091547d02` 的 `docs/studio-media-tasks-contract.md`、`docs/studio-media-read-contract.md`、`backend/internal/server/routes/app_oauth.go` 和 `backend/internal/service/app_video_tasks.go`。已有的公共桌面任务回执需 `models:read media:read media:tasks:read`，且 `VideoTaskStatus` 验证应用允许 scope、现有 app media principal、原 UUID、原用户/内部托管 Key、原授权 grant 的未退休绑定、原组、operation hash、固定 doubao-seedance-2.0-fast 15 秒 720p 产品。实际 SQL 精确匹配 `video_precharges`、`video_tasks` 与 `oauth_app_bindings`，不查上游；只有原用户/原应用/原授权/原组/原操作的本地记录。404 不代表没收费、供应商拒绝或允许新操作；关闭的媒体创建 gate 不阻止原有合规桌面只读查询。

B 专组与 Web 身份组均明确确认最新两个独立 Web 授权：

- `web_confidential`：仅 `profile balance:read usage:read`，没有任务原绑定。
- `web_catalog_confidential`：仅 `profile models:read media:read media:quote`，明确无托管 Key、无 `media:tasks:read`、目录 `media_tasks:false; media_invoke:false`。独立 catalog provider 不允许 task kind。

**以上均不能使用现有桌面/普通 API Key 的历史订单、不能补一个 scope 便读取其他应用的任务。** 尚不存在经审核的真实 Web 原创建/恢复授权合同与原 Web 任务。即使知道用户 ID、组、任务 ID、原 UUID、甚至正常目录令牌，也不能绕过现有绑定。未来只能在独立 Web 创建合同、原始授权持久归属并经 B 端明确授权和测试之后启用真实查询；新合同不得借用、创建或接管普通/桌面 Key。现有生产静态媒体创建 gate 不改。

## 独立服务器适配器，只允许本机合成合同

新增 `sub2api-web-receipt-reader.cjs`。它不挂默认 `web-local.cjs`，不进入浏览器；`WEB_RECEIPT_RELEASE_READY=false`，构造器对任何非合成、生产、非明确回环 TLS fixture、非专用 fixture ID/独立登记、未提供一次性 CA 或不符合明确的只读 scope/单原组等情况直接拒绝。无任何真实 provider 配置、secret、客户端授权或真实请求回退。该 synthetic fixture 配置不是新 Sub2API client type，不应将其写入真实站点。

本机已登记的 mock 原 Web 创建授权由服务端注入 authority，仅精确现有第一方会话绑定的 syntheticReceiptOnly、同一原应用、原组、独立原 grantRef 与本机 mock token 能通过。不会接受浏览器给的身份字段、Bearer 或 ordinary API Key；不从账号/目录保险库继承任何权限，不保存真实凭据，不执行 OAuth 兑换或扩大授权。现有 `createWebAccountRoutes` BFF 仍决定当前 session、原组，重新读目录与 receipt capability，原操作必须为规范小写 UUIDv4，按同一会话每秒一次/单笔进行中，出错不重试。

适配器仅以严格 Node HTTPS、显式临时 CA 验证、固定目标和 GET 使用既有接口形状：

| 明确读取 | 固定目标 | 约束 |
|---|---|---|
| 本站授权身份核对 | `/api/v1/app-oauth/me` | 不传组，不返回身份/Key字段到客户端；读取前后确认同一发行方、clientId、subject、active 和本机当前 grant |
| 当前原组目录 | `/api/v1/app-oauth/groups` | 不传组选择头；明确独立原任务授权且 media_tasks=true、路径固定，由原 BFF 投影再次核对 |
| 原操作快照 | `/api/v1/app-oauth/media-task?operation_id=<原 UUIDv4>` | 仅原 grant 所属组的单一 `X-KejiCode-Group` 及秘密 Bearer；不接受请求方 URL、不读取普通 Key、不查通用 gateway、不传 prompt |

无响应连接重定向或其他路径，禁止代理、跨站、自动重试、所有 POST、压缩或 64 KiB 超限响应。404/409/401/403/429 等返回已有 BFF 的严格状态；超时、畸形、未来状态、组或操作不符、重定向、失效、授权变化丢弃数据。只投影已有合同的原 UUID/网关任务ID、固定 SKU、真实返回的精确小数原预扣字段及本地账务/任务状态、时间和 automaticRetry:false。不会返回供应商 ID、输出 URL、原 prompt、采购价、token、grantRef 或响应原文。不存在从金额或状态判断实际费用、自动下单或退款。测试中的十进制值仅固定合成夹具，绝非实际消费。

Web 实际任务中心说明“目录授权并不包含 Web 原任务回执；桌面或普通 API Key 的历史任务不能从这里读取”。只有上游独立登记且明确 mediaTasks capability 后才出现原组和 UUID 输入；真实 Web 当前不会出现合成 reader 的能力。b-test 回执另明示测试站点本地记录不代表正式费用。无新任务、轮询、下载、取消或支付能力。

## 实证与限制

测试使用本机两个真实临时 TLS server（工作台和模拟签发站），独立 CA、标准证书校验、两名合成 Web 原 grant+同组不同原任务及同用户同组但不同 app 的模拟桌面原操作。模拟签发站只核对预置的固定原归属记录，**没有生成真实 OAuth/app Key、没有เงินจริง账务数据、没有实际 Go Web 授权实现**。普通账号和真实 B 新 catalog 四 scope 的形状严格不可读任务；两个合成主体的未来同 Web 原归属是单独测试注入，不是实际可用功能。

验证命令：
```sh
node --test studio/tests/web-media-receipt-provider.test.cjs studio/tests/web-catalog-routes.test.cjs
STUDIO_URL=https://fixture.invalid/v1 node node_modules/vite/bin/vite.js build --config studio/vite.config.ts
STUDIO_BROWSER=/path/to/chromium node studio/tests/web-media-receipt-provider.browser.cjs
```

本次执行：新真实 TLS 回执 5 组与原目录 BFF 6 组共 11/11 PASS；定向严格 TypeScript PASS；正式构建 4783 模块 PASS；Chromium 159 两宽实际入口 PASS，六次显式原操作 GET，零 POST、零外部目标、零异常。包括未受信任 CA、响应重定向、其他应用、原组/主体不符和读取中撤权的负例。

浏览器测试仅向两套私有临时 NSS 数据库导入本次 CA，不改系统信任、不关闭证书检查；浏览器仅与同源 HTTPS BFF 通信，无 Bearer、没有非本站请求或任何 POST。签发站收到的请求仅为固定的本机 GET。两个测试入口宽度分别 1280/390，手动恢复原组/已有 UUID，已明确的账户与 catalog grant 均无法查看原回执，原 Web mock grant 成功返回受控合成本地记录；外应用或他人原操作 404、原绑定 409/超时未知均无数据、不推断免费、不重试。真正 B 开放只读回执授权及已有同 Web 原任务的 Go/DB 实证仍缺失，届时需另行审批、独立验证，不能以本机 mock 代替。

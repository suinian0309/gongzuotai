# Web confidential grant · 可注入的服务端加密凭据生命周期

**状态：可审查候选，仅本机合成随机 key 和隔离 TLS 签发方实测；未接实际 B/A、真实密钥、生产保险库、账户或模型。** 延续 `WEB_IDENTITY.md`、`WEB_IDENTITY_PERSISTENCE.md`、`WEB_SUB2API_PROVIDER.md` 的 Web S256 + 固定 HTTPS 登记 + server-only Basic exchange，不扩大 `profile balance:read usage:read`，不增加真实支付、媒体、项目或素材权限。普通 Web 预览未配置仍 501，不隐式创建密钥、读取环境秘密、扫描凭据库或写入正式服务。

## 宿主接口（生产实现仍待独立审查）

- `createSub2ApiWebProvider` 接受 `credentialVault`，version=1、固定 `siteKey`（环境/站点 origin、issuer、client、tenant、region、callback、authorize endpoint、固定 scope 的 SHA256 指纹）、`encrypted:true`。同步 `get(ref)`、`list()` 返回 `{ref,revision,record}` 隔离副本；`create(ref,stagingRecord,capacity)` 原子校验唯一 handle/token 和容量；`compareAndSwap(ref,revision,nextRecord)` 原子校验修订号、不可逆迁移。受审宿主必须实现记录认证、CAS、并发、容量限制和故障恢复，不能以标志字段自证安全。非合成登记要求真实受审 `credentialVault`、`syntheticOnly:false`、`vaultVerified:true` 显式配置，否则直接拒绝。现有同步接口对应权威事务中的同步检查；生产若选择远程异步 KMS/HSM，必须评审其可信本地获取/缓存和事务适配（或重构权威接口），本候选并未替用户选定实现。
- `bindGrant(grantRef,binding)` 由可信宿主在精确 callback commit 时调用，一次绑定真实 `sessionRef/generation/expiresAt`；必须匹配已核实 subject、site、client 和三只读 scope，没有 groupId/授权组，不允许重新绑定另一代或延长期限。`isGrantCurrent` 仅接受该唯一绑定，读取前、两个 `/me` 和 `/usage` 间及最终展示前都检查当前授权。浏览器只持有原 `__Host-` HttpOnly Secure Cookie，不接触 access token、grantRef、client secret、vault key、内部会话编号或任何受信参数。
- `retireGrant(grantRef,binding)` 在可信宿主失效会话时先原子把确切授权标记 cleanup（即使会话已过期亦可标记），随后原 SQLite 事务删会话并排入持久撤权队列；网络失败不复活会话。Vault 状态更新与第一方会话 DB 是两个独立事务，若中间失误/崩溃，优先 fail closed，宿主持久暂存/cleanup 队列及 provider 的未绑定超时清理负责后续回收。不能宣称跨 DB 分布式原子提交。若保险库暂不可用，宿主仍失效原本地会话、保留撤权待办，不能谎称 issuer 已撤销。

## 合成加密存储

`openSyntheticEncryptedGrantVault({mode:'synthetic-encrypted-loopback',registration,directory,keyId,key})` 只接受明确 `synthetic:true`、`b-test` 的两回环或已审查保留 `.test` 登记，以及 caller 在私有测试进程内提供的 32-byte 专用随机 Buffer 和非秘密 keyId。要求 POSIX 私有 0700 owner directory 和 0600 regular database file，不跟随符号链接；Windows ACL 未验，拒绝该 synthetic 实现。**只有测试代码随机生成临时 key**，所有生产 key/KMS/保险库引入须用户批准；模块不生成、保存、打印、恢复真实 key。调用方在 close 后自行清零其测试 key，模块对自有副本做 best-effort 清零；JS 和 HTTPS 处理存活期间需要明文令牌、字符串与 GC 行为不能宣称硬件隔离或内存零残留。

SQLite 每个 record 使用 AES-256-GCM 鲜活12-byte随机 nonce 和16-byte tag；AAD 精确绑定 schema 版本、登记指纹、keyId、43-character 随机非认证 grantRef、record revision。token、subject、sessionRef、generation、expiry、状态均在 ciphertext 内，SQL 及 journal 只写密文；不保存 client secret、明文 access token、钱包资料或账户详情。初始化保有认证 key-check sentinel，错误/缺 key、不同登记、篡改/交换记录均拒绝打开，不猜测、不降级为内存/明文恢复。读取错误也在未返回账户内容前失败。普通无加密合成 fixture 保留内存 fallback，完整 provider 重启后旧令牌不可恢复。

状态迁移只允许 `staging`（已知新 token，在 `/me` 之前先入密文） → `active`（主体验证通过，绑定仅一次） → `cleanup`（立即失效） → `revoked`（真实 issuer 确认 `{}` 后仅保存不含 token 的墓碑）；任何 staging/active 可安全直接进 cleanup，禁止回退、延长 expiry、替换 token 或 subject。已知未绑定 grant 60 秒等待超时后进入可重试 cleanup，不能给 BFF 使用；远端兑换成功但响应/存储记录都丢失的不可知间隙仍需上游对账，不自动重发授权码。`drainCleanup` 每批最多32条，真实 revoke 成功才写墓碑，重复 revoke 幂等。墓碑有容量边界（老墓碑回收后未知 handle 必须报未确认撤销，不能显示成功）；没有后台网络轮询。并发按 SQLite `BEGIN IMMEDIATE`/revision CAS 验证，旧写入者不能把 cleanup/revoked 改回 active。当前 AES fixture 未提供外部单调版本锚、备份防回滚、生产 key 轮换、密文重包、高可用、跨实例容量策略或独立审计；真实生产仍须用户选定 KMS/保险库，备份恢复时复核 issuer 和撤权日志。GCM AAD/CAS 防行交换、无效篡改和常规并发旧写，**不能检测完整旧数据库备份回滚**。不保存真正用户令牌到测试 DB 或版本库。

## 验证方法与边界

```sh
node --test studio/tests/web-grant-vault.test.cjs studio/tests/sub2api-web-provider.test.cjs studio/tests/web-identity.test.cjs studio/tests/web-identity-durable.test.cjs studio/tests/web-account-routes.test.cjs
```

真实临时 TLS 两用户独立钱包，在正确随机测试 key 下关闭原 provider 与 authority/credential SQLite 再构造，合法 cookie 恢复原绑定；另起全新 Node 进程通过私有 stdin 接收本次合成 key/fixture 参数、打开密文并向实际本机 TLS fixture 做 `/me`/`usage` 读取，证明无共享 JS Map。错误账号/世代/expiry/scope 不触发上游读取；退出先禁用精确 grant，撤权模拟失败后重启仍 cleanup，真实本机 mock issuer 成功后持久 tombstone 无 token；未绑定 grant 只可清理，密码/令牌/主体验证和生产 vault 配置缺失均 fail closed。加密数据库字节检查无原始 token、key、subject/generation/sessionRef，认证密文交换和篡改、错 key、错 keyId、跨登记、双 SQLite stale CAS 均被拒绝。无真实凭据、模型或付费请求。

此前真实 Go/PG 及 browser UI 联调证据仍有效于当时版本。为后续回归本切片，两个真实 fixture runner 新增显式 `STUDIO_TEST_ENCRYPTED_VAULT=1`，仅在本次合成进程生成随机 key、开临时加密 vault、构造全新 provider 后复用原合法 Cookie，并在退出后清零/删除临时测试 vault。2027-01-02 北京16:00，新版真实双产品 catalog 浏览器 runner 已在家庭 WSL 同时使用独立账户与目录 AES-GCM vault、完整重开 provider 后实际读取双方合成账户/目录，并独立撤回及退出；Go/PG后验4个会话均撤销且零Key/usage/扣费。详见 [WEB_CATALOG_IDENTITY.md](WEB_CATALOG_IDENTITY.md)。本轮加密合成逻辑及实际两种vault browser联通均已通过；生产注册、正式凭据保险库与实际发布始终未验。

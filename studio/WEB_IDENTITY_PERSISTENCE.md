# Web 身份：仅本机合成的持久化与撤权回归

**未登记/部署生产或 B。** `web-identity-synthetic-store.cjs` 是一个可丢弃的本机宿主参考，用来实证 `WEB_IDENTITY.md` 的原子操作契约；**它不是 OAuth 服务、正式会话数据库、签发方适配器或正式登录安装指引**。默认 `web-local.cjs` 仍不挂载它，未登记入口 501，普通预览既不创建身份也不访问账户。示例只有临时 TLS 的 `127.0.0.1`/`localhost`（两个不同的 loopback HTTPS origin）；显式 `synthetic-loopback`、`synthetic:true`、`b-test`、精确 HTTPS client/callback/issuer 与三项固定只读 scope 全部同时满足才打开。真实公网地址、桌面回调、生产登记都拒绝。

## 合成宿主闭环

- Node 24 内置 `node:sqlite`，无需添加运行时第三方依赖；数据库仅保存在调用方明确给出的 owner-only 临时目录。本机 Linux 验证目录/普通文件权限及登记指纹；单独的数据库绑定 origin/client/issuer/region/tenant/environment/回调/端点/scope。不同登记不得重用数据库。没有扫描环境变量、接真实凭据、储存钱包余额/账户资料或启用生成。
- 首方 Cookie 为随机 256-bit 秘密，`__Host-`、HttpOnly、Secure、SameSite=Lax、Path=/，无 Domain；SQLite 仅保存其 SHA-256 摘要，独立随机浏览器标识和世代。登录成功原子删除旧上下文和该世代所有尝试、生成新 Cookie 与 sessionRef；旧 Cookie 不能再次读取 BFF。未登录上下文默认 10 分钟，已登录会话不会超过 grant 有效期或本机 24 小时上限。重复同名 Cookie 不选取任何一个。
- 保存 PKCE verifier、state 摘要、浏览器/世代绑定和五分钟有效期；单浏览器默认最多 3 个在途，同一个数据库默认最多 512 个上下文。事务锁下只消费与当前浏览器及世代匹配的一次尝试；错误浏览器不烧掉正确尝试，过期/已消费尝试不可重放。重启仅恢复 SQLite 的状态，不恢复已消费授权码或已退出会话。
- 既有 `createWebIdentityRoutes` 和 `createWebAccountRoutes` 复用同一个 SQLite 绑定，不新增身份 API 或余额计算。BFF 原合同在读账户数据前后都检查有效期与精确世代。宿主撤权 `revokeSession(sessionRef,generation)` 为内部函数而非 HTTP 路由，只能由已经核实的宿主事件调用；不提供任意用户参数的远程撤权。失效、退出、换会话时在同一事务内删除原上下文并排入 grantRef 清理队列；撤权中止在途回调与异步账户读取。清理失败也不会恢复本地会话。
- 合成 provider wrapper 在交回 grant 前先写一个持久化暂存清理记录（35 秒，比身份路由最大等待时间长），成功 commit 原子移除该记录。若已消费回调在交接处中止、退出、超时或重启，记录到期后可清理；立即 discard 的路径直接入队。测试调用 `provider.drain()` 进行按批重试（最多 32 项）；mock 撤权函数必须幂等，因为服务成功、数据库更新前中断可重试。未提交的 grant 不进入 BFF。过期上下文在下一次解析或 drain 回收。本模块不运行后台线程、不发网络请求、不宣称上游撤销成功。

## 可核验测试

```sh
node --test studio/tests/web-identity.test.cjs studio/tests/web-identity-durable.test.cjs
STUDIO_TEST_CHROMIUM=/path/to/chromium node --test studio/tests/web-identity-browser.cjs
```

真实临时 TLS 路由、两个独立浏览器上下文、合成账户 A/B 的既有 BFF 精确数据；同一个登记在授权回调前及成功会话后关闭/重开数据库，另一个 Node 进程读取同一绑定证明状态没有依靠 JS Map；两独立进程并发消费同一尝试仅一方成功；验证 Cookie 轮换、错误浏览器、过期/重放、退出撞回调、撤权撞异步账户读取、失败撤权重启可重试、未提交 grant 后续清理、跨登记拒绝、无登记 fail closed。测试仅使用临时目录和临时 CA，无实际登录；浏览器测试在临时 NSS 证书库导入本次 CA，不关闭证书校验。

## 生产放行仍未验证

正式宿主必须改用经评审的生产数据库、守护进程与事务级并发/容量控制、加密保管凭据及日志最小化，具备独立的 verified registration、实际 issuer token exchange、真实撤权事件验签与策略、共享实例权威、负载/恢复/时间漂移测试、活动 grant 与撤权重试的监测清算、上游孤儿 grant 对账。真实的进程崩溃在签发方完成交换和本地记录返回值之间仍需上游幂等或对账机制，本机不能保证那个远端间隙。SQLite 明文 verifier 与 opaque mock grantRef 不可替代真实密钥保险库；Windows ACL/容灾、高可用、跨进程高并发、真实 TLS 反代和真实 B 注册均没有验收。严禁把本合成文件当正式账户系统或部署到生产。

**续接：** 合成 provider 可采用独立服务器侧 AES-GCM 凭据 vault，按唯一 sessionRef/generation/deadline绑定并即时标记撤权，非合成登记要求实际受审保险库；见 [WEB_CREDENTIAL_VAULT.md](WEB_CREDENTIAL_VAULT.md)。本页原来的 mock authority 不持久化上游真实凭据，默认预览仍未配置。

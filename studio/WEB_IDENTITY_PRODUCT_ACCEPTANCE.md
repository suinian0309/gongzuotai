# Web 身份 × 项目/素材/回执：整站合成验收

仅本机合成，不接 B/A、真实用户、生产凭据或支付模型。从 `84fcf8c` 实际 Studio Web 构建（网关为 `fixture.invalid`）出发；两个临时 CA 的 TLS 站、两个独立登记、三套全新的 Chromium 桌面/窄屏上下文，使用真正产品壳、现有 identity/BFF/项目/素材/回执路由和持久化会话，不把已登录状态硬编码到页面。原有 profile、项目、素材接口无新增权限或路由。整个测试只允许 fixture 的 loopback origins，禁止其他请求。

## 运行

```sh
STUDIO_URL=https://fixture.invalid/v1 node node_modules/vite/bin/vite.js build --config studio/vite.config.ts
STUDIO_TEST_CHROMIUM=/path/to/chromium node --test studio/tests/web-identity-product.browser.cjs
```

要求 Node 24、既有 Vite 构建依赖、Linux Chromium/Playwright、OpenSSL、certutil、Node 内置 SQLite。把临时自签 CA 仅加入本次浏览器 NSS 库，不关闭证书检查。脚本仅在测试时导入 host fixture；它不是生产 Web 登录或部署入口。

## 验收行为

1. 从实际个人中心点击登录，确认合成 issuer 授权，再返回真实账户页，读取本站真实合成 BFF 的精确账户余额。普通 Web 登录的三项 scope 不单独取得工程、素材或媒体回执；实际服务返回 403 且不得读取媒体提供方。fixture 独立站点登记、宿主显式授权项目与素材，项目授权不会继承素材、媒体授权。
2. 实际导演页拆两镜并创建本机项目，经预检明确保存为账户第 1 版，再在账户素材页明确同意上传自制 TXT。无静默或重复上传。
3. **媒体仅在独立合成 host fixture 另授范围后测试**：它为特定 sessionRef/generation 的既有合成账号赋予独立的已验证模型/媒体读范围和分组，精确校验旧只读登录 binding 的 live generation 后才组合授权。测试任务查询已有合成操作、原预扣金额完整显示、私有内容不投影。绝不修改 Web identity 登录的固定三 scope、不给创作或真实结算权限，未实现媒体授权的真实注册流程。
4. 重启首方 SQLite 会话权威和 BFF/私有服务实例，现有登录有效，旧目录上下文 409。390px 新会话登录同账号，可恢复独立项目 ID 和原先素材正文；原设备退出后另一浏览器不受影响。
5. 原桌面浏览器退出并切换另一账号，独立权限也只看到空目录；拿已有工程/素材 ID 读不到 A 的版本/正文（404），旧上下文 409，回执未知 404 而不是 0 元。另一个登记的租户/签发方（同 subject）同样读不到。退出后所有三种服务拒绝（401），媒体提供方零调用。只有两次预期写操作；无外站流量、页错误、模型调用、真实数据或其他账户钱包。
6. 确认会话已知到期时刻在可见账户页无新请求、更新状态、清除余额并显示重新登录。此前真实页面的内层卡片有到期计时，但外层账户状态和登录按钮持续称已连接；在基线产品壳将时钟推进至过期后实测找不到“本站会话已过期。”（测试超时失败）。修复使 `WebAccountSurface` 与子卡片到期语义一致，设置 generation 防止旧计时影响新请求，保持服务端会话权威。未宣称浏览器能主动获知尚未收到的远程撤权事件；服务端每次请求仍核对实时授权。

生产前仍需真实 B Web 登记、固定签发方适配、存储与运营授权、独立媒体 scope/分组授权、域与 TLS/账号备份及撤权审计。在本机整站通过，不等于线上可用或真实账务已经验收。

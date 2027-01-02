# Web 身份交接：精确 HTTPS 登录与会话边界

**状态：本机合成流程，未登记或连接任何实际 OAuth 提供方。** 公网 B Web 客户端/回调仍是放行前置；常驻 B、A、现金账本、付费模型与支付均未触碰。基于 Studio `d4ab9fe` 账户 BFF 与 Sub2API 候选 `1617393` 的 `docs/studio-api-contract.md`。桌面 loopback、Android App Link、桌面令牌和默认 API Key 均不能代替网页登记。

## 用户操作

工作台已有账户投影报告已登录、未登录或过期时，个人中心显示“管理本站登录会话”或“前往本站登录”；未登记时不误报“可以登录”。独立 `/studio/identity` 页面说明只读范围和目标站。本人点击继续，浏览器跳转唯一登记的授权端点；原站精确 HTTPS 回调校验一次性状态、PKCE、站点/租户/浏览器绑定和有效期。回调后跳回不带查询参数的会话页。本人可退出当前浏览器，再返回工作台。不得根据 URL、请求头或浏览器缓存断定当前账户。

未注入登记/适配器时，四个 identity 路由一律 501。本机普通预览没有可用账户；它不创建会话、颁发凭据或联系任何签发方。现场测试方不得以测试 harness 作为生产认证系统。

## 服务端接入

唯一前缀 `/studio/identity`；GET 本身显示状态，POST `/start` / `/logout` 为同源、空请求体，GET `/callback` 是固定 HTTPS 回调。除调用本站可信处理器外无网络访问。明确登记来源/签发方（不同应用或租户独立实例），clientType=web、clientId、精确 callback、精确 authorize URL、已验证登记证明；范围固定为 profile、balance:read、usage:read，不包含刷新、模型或媒体。必须是真 TLS 且保留 Host；任意转发身份头不参与认证。TLS 终止时需要由受信前端与应用之间重新建立 TLS，不能简单相信 forwarded proto。

`createWebIdentityRoutes({registration,authority,provider})` 返回 Node 路由。对不属于本模块的路径返回 false；对本模块路径写响应并返回 true。账户/目录/项目/素材继续沿用既有 BFF 权限，**不得**把本模块的只读登录范围当作目录、存储或生成授权。

宿主负责唯一的第一方会话权威和已登记的 provider 适配器：

- `authority.context(req,res,{site,bootstrap,signal})` 解析宿主已有私密会话。仅打开入口页可建立未登录的浏览器上下文；返回服务器内 `{browserRef,generation}`，不以用户选择的站点或 ID 代替。宿主的首方 Cookie 必须是新随机、高熵、HttpOnly、Secure、SameSite=Lax、host-only，不能跨租户/域复用。
- `isSignedIn(context,{site,signal})` 精确验证当前站点、世代和有效期。`putAttempt(attempt,{site,signal})` 在服务器保存随机 state、S256 verifier、固定回调/范围、绑定和五分钟有效期。限制同时在途数量，过期清理，禁止记录这些材料。`takeAttempt({state,browserRef,generation},{site,signal})` 原子地仅消费当前匹配的一份交易；在共享存储上实施、过期失败。
- `provider.redeem({site,code,verifier,scopes,signal})` **只**联系登记签发方的获准 token/账户接口，依照已登记的 Web 客户端认证方式验证 issuer、audience/client、subject 和实际授予范围。宿主须使用已审查 OAuth 客户端；本模块不指定或尝试实际 provider 的地址、密钥或登录方式。返回 `{grantRef,issuer,clientId,tenantId,environment,region,subject,expiresAt,scopes}`，私有 grantRef 仅为服务器登记句柄，不是令牌。不能使用浏览器提供的对象。超时/取消应自行清理或撤销迟到的结果。
- `commitSession(context,grant,{site,signal,req,res})` 在写 Cookie 之前原子比较原浏览器绑定、世代与有效期；成功才可轮换第一方会话、退休旧 Cookie，并使现有 BFF 读到同一份 binding。不得写第二套账户系统。返回 true/false；冲突/退出/中止不得恢复已终止会话。回调拿到无效或被拒的 grant 时调用 `provider.discard(grantRef,{site})`；宿主负责可靠的遗留授权清理（含超时和断网）。
- `endSession(context,{site,signal,req,res})` 原子失效原会话、所有待处理登录（或递增权威世代）、刷新材料及旗下已挂接访问授权，撤销或持久化安排撤销，再清 Cookie。统一在实时 BFF 读取前后复查当前会话。测试 adapter 仅用于合成模拟，正式部署仍需容量限制、故障恢复、撤权策略、适配器审计和流控。

不存储浏览器 token、不跟随动态回调、不从环境变量扫描凭据；无通配回调/CORS、免费试单和绑定绕行。错误页不回显授权码/原始错误等材料。入口允许严格同源导航 Origin，跨站授权页仅允许已登记 issuer，回调响应 no-referrer、no-store。

## 实证与未验边界

- `node --test studio/tests/web-identity.test.cjs`：两个临时 HTTPS 监听、独立临时 TLS 测试 CA。本机两个账号分别进入原 BFF，保留各自原币金额；退出/过期、不同账户/租户/登记、不匹配授权、重放、退出撞上回调、缺登记默认关闭验证。合成“签发方”仅保管短期测试授权码；不模拟实际账户密码、不创建外部用户。
- Linux 实际浏览器回归（Node Playwright、Chromium、certutil、OpenSSL）：`STUDIO_TEST_CHROMIUM=/path/to/chromium node --test studio/tests/web-identity-browser.cjs`。在临时 HOME/NSS 信任库仅导入本次测试 CA，不使用 ignoreHTTPSErrors；访问 127.0.0.1 和 localhost 两个不同 HTTPS 站点，两个全新上下文（1280×800 与 390×844）各自显式点击确认并读取已有账户 BFF，退出第一账户不影响第二。普通浏览器/日常资料不改；授权码、Cookie、token 不输出。
- 合并后必须使用完整工作树重跑原有构建和回归。未接正式账户服务、未验证真实注册/Cookie 域/反代 TLS 或线上撤销；没有已上线的结论。验收页面为本机真实 identity 表单和原 BFF，返回工作台的根页面为专用测试壳，不等于生产打包页面全流程验收。


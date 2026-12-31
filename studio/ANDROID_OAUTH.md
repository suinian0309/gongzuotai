# Android 原生账号授权：当前能力与后续站点契约

## 当前状态（2026-12-31）

- Android Studio APK 的原生账户 OAuth **暂不开放**；原有用户手工填写 API Key 的方式保持独立。客户端不接收、保存或内置 OAuth client secret。
- 站点本地候选 `candidate/desktop-3215` 的 `backend/internal/service/app_oauth.go` 中 `desktopCallback` 仅接受精确的 `http://127.0.0.1:<port>/oauth/callback`，端口 1024–65535；`desktop_public` 应用仅支持窗口和每次确认，令牌兑换为表单 client_id + PKCE。
- 这套桌面合约不保证 Android 可用。当前 AndroidManifest.xml 只有 MAIN/LAUNCHER，无已核验的 App Link；不添加未经登记的 intent-filter、不借用 Windows 48151 回调、不将登录页面或授权令牌注入 WebView。
- `src/studio/accountPlatform.ts` 提供纯平台能力与回调校验：Android 和普通 Web 固定 unsupported；Windows/DSH 需真实原生 host bridge、站点候选部署和客户端登记的明确证据，才能返回 ready。测试夹具可显式提供合成证据。无外部登录或网络调用。

## 对齐后才可实际开发的 Android 契约

1. 与站点团队确定 **Android 单独公开客户端** 的名称、scope、B 测试 HTTPS callback（无需 secret），由站点实现并审核其准确回调允许列表。当前尚未登记 URI；此文不虚构地址。
2. 站点和应用发布方配置 Digital Asset Links；用实际签名证书、应用包名和站点主机进行关联验证。验收必须证明 Android 将已登记 HTTPS App Link 交给本应用。测试与正式应用签名/站点必须分别核对。
3. 登录由用户明确点击后，通过系统浏览器或标准 Custom Tabs 进行，使用随机且单次消费的 state、PKCE S256 及短期内存授权事务；应用在 native 层校验 HTTPS scheme、exact host/path、参数唯一性、state 以及事务时效，只在成功后兑换授权码。此时仍需在站点端按准确回调及 PKCE 校验。不可从网页 DOM 或第三方会话抽取令牌。
4. Android 原生端持有 token，不通过 JS bridge/IndexedDB/localStorage 将 token 暴露给渲染页面。初次实现只保留内存会话；若未来需要持久化，使用 Android Keystore 支持的加密存储并允许用户退出；刷新串行、轮换后原子替换，不自动重放收费推理请求。
5. 客户端只读账户面板由原生层返回最小化身份、余额、计费方式、授权分组等字段，资金金额保留服务器精确字符串，订阅余额仍为 null。真实推理与充值不在此次账户联调内。

## 验收顺序

- 先使用合成假账户、模拟 authorization response 和 token/usage fixtures 验证状态机、错误、伪造/非匹配回调拒绝和用户拒绝处理。
- 站点候选完成 B 部署和 Android 客户端登记后，使用正式批准的 Android 测试签名和 Android 15 模拟器，验证系统浏览器授权、App Link 返回、真实只读账户信息、余额、登出与失败回退；真实设备另做验收。
- 当前 B 主域在历史交接中为 https://test.kejicode.cn；这不证明最新 OAuth 候选或 Android registration 已部署。此次不连接 B、不登录账户、不生成模型调用。

# 当前端实际能力与发行边界

2027-01-02，基线 `f246e9714e76bd0a4dd6e1138d50d87830ff8642`。

- 组件 `PlatformCapabilities` 以实际可调用的原生桥和工作区加载状态推导本机状态，不依赖 UA，不自行推断站点部署/账号授权。宿主桥冲突时禁用本面板的试导出和账户检查。
- 主动点击“检查 Host 授权能力”才读取 DSH 本机 Host 的既有 capability。即使返回 available，也不代表 B 已部署、用户已登录或真实模型可调用。Windows 只读 OAuth 入口及目录桥存在也仅标待验证；Android 原生 OAuth 暂无已验证 App Link；Web 暂无安全公共授权后端。
- “导出一份测试 TXT”只由用户点击后产生固定匿名合成文本，不读取用户作品、API Key、账户或实际业务数据。Android/浏览器发起请求不能当成确认写入。桌面文件对话框按返回结果说明。
- 本机草稿/作品/手工工程文件与云同步严格区分；检测到 Host 加载成功不证明未来写入、备份或账号隔离。不发推理、支付、真实账户或外网请求验证。

## 复现

- `vitest run src/studio/platformEvidence.test.ts`：七组 capability 门控和故障路径。
- 设置 `STUDIO_ELECTRON_RUNTIME` 为本机未打包 Electron 可执行文件，再运行 `node studio/tests/platform-capability-smoke.cjs`：实际渲染四种合成桥环境、窄屏、冲突桥拒绝、零自动检查、显式 Host 查询、合成原生文件请求及真实浏览器本机 TXT 下载。不把合成 Android/DSH 桥测试记为真实设备验收。

## Android debug 基线打包证据

已使用本机现有 JDK 21、Android API 35 SDK 与构建工具、独立测试生成的 debug 签名，执行当前完整 f246e97 Studio Web 构建和 `studio/android.ps1`。网关构建变量为不可解析的示例域 `https://gateway.invalid/v1`，没有访问任何实际网关。

输出为忽略的 `.artifacts/Kejicode-Studio-debug.apk`，218703 字节，SHA-256 `4DA84B162E241259386ED8039B50E4B425DDC93865CB058984CC5E876FD97AA8`，apksigner 验证 v3 通过，只有一个 debug 签名者。aapt 确认包名 `com.kejicode.studio`，minSdk 28，target/compileSdk 35，入口 Activity 以及 INTERNET 权限，allowBackup=false、usesCleartextTraffic=false，只有 MAIN/LAUNCHER。包内有完整当前业务 UI、专业编辑器、DEX、网关配置和自有 starter catalog 静态资源。最新能力组件需随集成分支下一次构建方可进入 APK。

本轮没有安装至真实手机或现有模拟器，没有生成正式发布签名、登录真实账号、验证公网站点、部署、上传 APK 或签名文件。四端实际设备及正式发行验收仍须逐项执行。

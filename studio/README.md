# Kejicode Studio 开发版

上游 paipiange2/gongzuotai 0467143。共享界面在 src/studio，独立端入口和打包脚本在 studio。继续使用上游 MIT 许可及第三方声明。首页模板图为本次设计生成的示例素材。

## 使用

点击连接并输入个人 API Key，验证后在图片、视频、写作页选择有对应能力的模型。模型列表来自当前分组，尚未按类型过滤。模板只填入提示词，不上传参考图。生成会产生实际费用。若网关超时，先核对用量再考虑重新提交。视频任务手动刷新，停止跟踪不会取消服务端计费。会话密钥和作品列表不写入本地数据库，退出前请保存需要的作品和任务编号。链接结果请及时复制保存。

DSH 仍使用 dsh-paipiange 插件标识和 paipiange 内部命名空间，不能与上游同名插件并装。使用独立测试 profile 验证本地包，勿从公共 npm 安装同版本来代替本地构建。原版工坊保留自己的设置、模型与数据。独立端暂未移植原版工坊的本地渲染、发布和 SQLite 任务库。

## 在 Windows 构建

使用 Node 24、pnpm 9.11、PowerShell 7。设置进程环境变量 STUDIO_URL 为自有网关的 HTTPS 地址（以 /v1 结尾，无尾斜杠，不带凭据）。该地址会写入本地构建产物，不能放密钥。依赖按锁文件安装。

```powershell
pnpm install --frozen-lockfile --ignore-scripts
pnpm typecheck
pnpm exec vitest run src/studio/gateway.test.ts src/host/api/webServerAdapter.test.ts
pnpm build:plugin
pnpm check:bundle
New-Item -ItemType Directory -Force .artifacts
npm pack --ignore-scripts --pack-destination .artifacts
pnpm build:studio
./studio/windows.ps1 -ElectronDirectory $env:ELECTRON_DIST
./studio/android.ps1 -Tools $env:ANDROID_BUILD_TOOLS -Platform $env:ANDROID_PLATFORM
```

ELECTRON_DIST 指向专用的 Electron 45.8.2 Windows x64 发行包解压目录，脚本会在该副本中写入 resources/app 并重命名 electron.exe。每次正式重建请从干净副本开始。Android 使用 JDK 21 的 JAVA_HOME、Android Build Tools 35 和包含 android.jar 的 SDK Platform 35。仅生成调试签名 APK，最低 Android 9，需要现代 Android System WebView。输出在 .artifacts。发布版需另行签名。Android 使用 WebView 和固定网关的原生 HTTPS 桥。移动响应上限 12 MiB，桌面 MP4 预览上限 32 MiB。

## 验收范围

上线前分别验证 DSH 实机加载、Android 安装和文件保存、真实分组的模型清单、写作、生图、视频创建及下载。检查错误响应、余额、计费与重复请求。不要把真实凭据、用户作品、签名或生产配置写入测试或仓库。

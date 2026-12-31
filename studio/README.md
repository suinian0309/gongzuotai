# Kejicode Studio 开发版

上游 paipiange2/gongzuotai 0467143。共享界面在 src/studio，独立端入口和打包脚本在 studio。继续使用上游 MIT 许可及第三方声明。首页模板图为本次设计生成的示例素材。

## 使用

点击连接并输入个人 API Key，验证后在图片、视频、写作页选择有对应能力的模型。模型列表来自当前分组，按名称提示自动分类，仍可手动显示全部；具体能力及计费以实际分组为准。图片可选择参考图进行编辑。模板与提示词库只填入提示词，用户主动点击生成才会提交，生成会产生实际费用。若网关超时，先核对用量再考虑重新提交。视频提交后自动查询状态，重启后需重新连接并主动恢复；暂停、忘记本地任务不取消服务端计费。作品和待处理视频任务保存在本设备 IndexedDB，API Key 不保存。链接结果可能过期，请及时复制或另存。

DSH 仍使用 dsh-paipiange 插件标识和 paipiange 内部命名空间，不能与上游同名插件并装。使用独立测试 profile 验证本地包，勿从公共 npm 安装同版本来代替本地构建。原版工坊保留自己的设置、模型与数据。独立端暂未移植原版工坊的本地渲染、发布和 SQLite 任务库。

## 在 Windows 构建

使用 Node 24、pnpm 9.11、PowerShell 7。设置进程环境变量 STUDIO_URL 为自有网关的 HTTPS 地址（以 /v1 结尾，无尾斜杠，不带凭据）。该地址会写入本地构建产物，不能放密钥。依赖按锁文件安装。

```powershell
pnpm install --frozen-lockfile --ignore-scripts
pnpm typecheck
pnpm exec vitest run src/studio src/host/api/webServerAdapter.test.ts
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

## P0 开发交接

见 [P0_HANDOFF.md](./P0_HANDOFF.md)，包含持久化、图片编辑、提示词库、视频恢复与实测范围。

## 专业工作台整合路线图

本轮与后续完整功能矩阵、实际验收与构建产物见 [ROADMAP.md](./ROADMAP.md)。

[上游 0.5.6、漫画童书、在线提示词和三端验证](./P1B_HANDOFF.md)

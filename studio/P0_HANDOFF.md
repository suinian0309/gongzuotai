# Kejicode Studio P0 交接（2026-12-31）

## 范围

- 本项目是 `suinian0309/gongzuotai` 的独立工作台开发分支 `studio/multiplatform`，基线 `ab368d2`；不属于 Sub2API 服务端代码，也不包含正式站 A/B 的部署。
- 保留 DSH 原版工坊入口。Windows/Electron 和 Android/WebView 共用 Studio 前端；不宣称已经把所有原版复杂工作流完整迁入独立客户端。
- API Key 只保存在会话内。不会自动进行有费用的生成、重复提交或者自动登录。

## 本轮新增

1. 本地 IndexedDB 作品库：图片、写作、视频及任务标识可在客户端重启后恢复；不持久化 API Key。作品最多自动允许新增80项，达到上限先提示导出和删除，不静默淘汰历史作品。媒体 URL 可能失效，重要作品及时另存。作品保存在本设备本地而非云同步。
2. 视频任务：提交一次后自动 GET 状态，暂停/恢复不会重复提交；应用重启后显示未完成任务，需用户重新连接密钥并明确恢复。忘记本地任务不取消服务端任务或费用。
3. 模型分类：依据模型 ID 的名称提示显示聊天、图片、视频类别；可手动显示全部。它不是服务商能力鉴权，实际接口支持以账户权限为准。
4. 图片编辑：选择1–4张 PNG/JPEG/WebP 参考图，单张≤4MiB、合计≤8MiB，Node/Electron/DSH 与 Android 均走 `POST /images/edits` multipart；单图字段 `image`、多图字段 `image[]`。格式、数量、大小及文件签名均校验。
5. 提示词库：原版通用1145条、GPT-Image-2 541条；搜索、分类、查看、修改并一键应用。DSH 走原有只读目录 API，独立客户端按需读取本地生成的 `studio-prompts.js`。新外部来源 `lukaizj/prompt-gallery` 提供11个官方分类及完整 JSON 的下载入口，用户显式导入后可搜索、筛选、修改默认变量、一键套用；不自动外连，不捆绑第三方预览图或上传本地数据。

## 构建和使用

参照 `studio/README.md`。当前 Windows/Android 安装包输出到 `.artifacts`（旧 ab368d2 安装包保留在 `.artifacts/p0-baseline-ab368d2`）；新 DSH npm tarball 输出到 `.artifacts/p0-next`，只供私有开发和本地验收，未发布 npm 或正式 tag。所有构建产物均为忽略文件，不进入 Git。

## 验证边界

- TypeScript 和新增21项针对性离线测试已通过，DSH bundle 客户端4.81MiB、低于7MiB阈值；标准 Vite/Web、Windows ZIP、Android debug APK 构建成功。
- Windows Electron 实际入口通过合成模型、写作、图片生成、multipart编辑、视频自动查询、重启作品与未完成任务恢复的验收；确认未持久化密钥、恢复只GET、没有重复POST，未出现 renderer 错误。
- Gallery 实际 file:// 入口验证原版1145+541条加载；外部合成 JSON 导入、查询、变量编辑与一键套用均通过，390px窄屏布局无横向溢出。
- APK 编译和 v3 debug 签名校验通过；本机 adb 设备列表为空，未能实际安装 Android 设备。Windows 亦未使用真实生成密钥。
- 真正的 DSH profile 安装须在隔离 profile 验证，勿直接覆盖正在使用的 desktop profile；真实模型、支付、正式服务未调用。
- 全量原版测试必须在原生 SQLite 绑定可用的 Node/Electron ABI 下运行；本轮环境最初缺少 Node24 ABI137 binding，不能将仅针对性测试通过等同于所有原版工坊功能已验收。


### 可复现 Windows 验收脚本

从项目根目录运行 `node studio/tests/windows-p0-smoke.cjs`，测试需要 Playwright Core（若已在其他工具目录安装，设置 `STUDIO_PLAYWRIGHT_CORE` 指向其模块目录），可用 `STUDIO_ELECTRON` 指定本次打包的可执行文件。脚本创建全新隔离 profile、拦截网关全部请求并使用合成响应，不会调用真实生成接口。

### 安装包校验（本轮本地构建）

| 文件 | 字节 | SHA-256 |
|---|---:|---|
| Kejicode-Studio-win-x64.zip | 162619261 | 88a0c5c3b848c3ebbc9fbfae50ecd0fc7445ce1173d576c41bf3eb69882df259 |
| Kejicode-Studio-debug.apk | 4137721 | 1c820ff11023bac5767954dc69a5fe8d4eb8ca765a245b7d1f1490206d8282fb |
| p0-next/dsh-paipiange-0.5.5.tgz | 23363862 | 5b6854d52b9c7e7dbe699d5a1e143c520f3f340b40c081a0a0022f4224e119ab |

DSH 实际 CLI 0.3.0-rc.5 可初始化隔离 web profile；其安装命令离线缺少 npm 元数据，正常官方 registry 下载则遇 ECONNRESET（source-map 等），暂未完成实际安装。现用 desktop profile 未改。实际 DSH Electron 44.11.5 / ABI149 与仓库自带 SQLite 原生绑定吻合，内存查询 SELECT 42 通过。普通 Node24 ABI137 预编译资产的下载受 TLS/网络限制，本机也无 Visual Studio C++ 工具链，不能将该宿主环境问题归为 P0 代码回归。

### 全量原版回归与基线对照

在真实 DSH Electron44.11.5（ABI149）的离线 Node 模式下，P0 全量测试共224文件：215通过、7失败、2跳过；1623用例通过、18失败、21跳过。失败在未修改的原版 paths、HotTopic、Harness、OpenMontage Bridge/Engine/HostApi 等测试，另 OpenMontageInstaller 测试文件加载失败。随后从 Git 基线 ab368d2 单独导出旧源码，在同一 ABI 与相同依赖下仅重跑这7个失败文件：仍18失败、58通过、7跳过；失败标识逐项比较（包含一个文件加载失败）19对19，差集为0。因此本轮未新增这些失败，不过不能将原版工坊称为全量绿灯。SBOM 校验在当前与基线均报告原清单过期，依赖本轮未改，不为修复本轮 P0 擅自重算旧清单。

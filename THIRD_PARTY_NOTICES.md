# 第三方软件声明（Third-Party Notices）

- 审核人：Paipiange Codex
- 审核日期：2026-12-17
- 适用版本：`dsh-paipiange@0.5.3`（含 OpenMontage 接入，T56 审查）
- 机器可读清单：[SBOM.json](./SBOM.json)（CycloneDX 1.5，267 个组件：255 个生产 npm 包 + 12 个外部/内嵌审计组件）

本仓库（拍片哥工作台 / paipiange）在开发与运行时使用下列第三方软件。本文档列出实际使用方式、许可证与发行边界；若分发本软件或其衍生作品，请保留相应许可证与版权声明。本文档不构成法律意见。

## 1. 发行范围与审查结论

npm 发行包（`package.json` 的 `files` 白名单）只包含：`lib/`、`locale/`、`engines/writing-styles/khazix/`、`cordis.patch.yml`、`README.md`、`CHANGELOG.md`、`THIRD_PARTY_NOTICES.md`、`SBOM.json` 与根 `LICENSE`（MIT）。发行包**不包含** OpenMontage 引擎或 Bridge 源码、Python venv、`.env`/数据库/日志/用户数据、Remotion 或 FFmpeg 二进制、模型权重、音乐素材，以及 `.woff2` 字体文件。

| 风险项 | 审查结论 | 当前处置 |
| --- | --- | --- |
| 依赖漏洞 | `pnpm audit` 与 `pnpm audit --prod` 均为 0 vulnerabilities | 升级 `vitest` 至 4.1.12，`pnpm.overrides` 固定 `ws@8.23.2`、`cross-spawn@7.1.2`、`semver@7.8.6`、`tar@8.1.9`；提交 `pnpm-lock.yaml` |
| OpenMontage AGPL-3.0 | 仓库与 npm 包不含 AGPL 引擎/Bridge 源码 | 独立目录/独立进程/用户显式安装；对外分发引擎/Bridge 时按 AGPL 提供许可与对应源码 |
| Remotion 特殊许可 | 非 OSI 许可；未在 npm tarball 内再分发 Remotion 源码 | `dependencies` 由包管理器从 npm 安装；已披露 Company License 触发条件与禁止转售条款 |
| FFmpeg GPLv3 构建 | 不随包分发二进制 | 仅调用用户 PATH 中的外部 `ffmpeg`/`ffprobe` |
| HyperFrames | 可选外部运行时，当前不启用且不打包 | 后续启用或捆绑前重新审查 |
| 字体 | OFL-1.1；npm 包不含 `.woff2` | 源码仓库保留字体与完整 `OFL.txt`/`LICENSES.md`；运行时下载字体时同时缓存并校验许可文件 SHA-256 |
| 模型/音乐/供应商 | 不内置模型权重、音乐或付费素材 | 用户自行配置的模型/素材/API 由用户与服务商条款约束 |

## 2. 生产 npm 依赖

完整包名、版本、purl 与许可证见 [SBOM.json](./SBOM.json)。生产依赖共 255 个 npm 包，许可证分布（含下方 12 个审计组件）为：MIT 205、Apache-2.0 7、BSD-2-Clause 9、BSD-3-Clause 6、ISC 14、MPL-2.0 4、Remotion License 11、AGPL-3.0-only 2、GPL-3.0-or-later 1、OFL-1.1 2、CC-BY-4.0 1、Unlicense 2、Python-2.0 1、BlueOak-1.0.0 1、0BSD 1。

主要直接依赖：

| 包名 | 锁定版本 | 许可证 | 说明 |
| --- | --- | --- | --- |
| `remotion` 及 `@remotion/*`（bundler / cli / renderer / three 等 11 包） | 4.0.542 | **Remotion License**（非 MIT） | 本地视频渲染；详见第 3 节 |
| `react` / `react-dom` | 18.3.1 | MIT | UI 框架 |
| `@react-three/fiber` | 8.18.0 | MIT | React 3D 渲染绑定 |
| `three` | 0.170.0 | MIT | 3D 引擎 |
| `@deepseek-ai/cordis` | 4.1.0 | MIT | DeepSeek Harness 插件框架 |
| `@phosphor-icons/react` | 2.1.10 | MIT | 图标库 |
| `typescript` | 5.9.3 | Apache-2.0 | 类型系统 |
| `ws` | 8.23.2（override） | MIT | WebSocket |
| `yaml` | 2.9.1 | MIT | YAML 解析 |
| `better-sqlite3`（JS wrapper 内嵌于 `lib/vendor/`） | 12.11.1 | MIT | SQLite 持久化；原生二进制由部署脚本按 Harness Electron ABI 重建，不在 npm tarball 中 |

其他需注意的非 MIT 传递依赖：

- `@mediabunny/*` 4 个编码器包：**MPL-2.0**（文件级 copyleft；未修改源码，按原样使用）。
- `caniuse-lite`：**CC-BY-4.0**（数据）。
- `graceful-fs`：**BlueOak-1.0.0**；`argparse`：**Python-2.0**；`tslib`：**0BSD**；部分包为 **Unlicense**。

## 3. Remotion License（双重许可，非 MIT）

`remotion`、`@remotion/bundler`、`@remotion/cli`、`@remotion/renderer`、`@remotion/three` 等包使用 **Remotion License**（见 `node_modules/remotion/LICENSE.md` 与 https://www.remotion.dev/license ），而非 MIT。要点：

- **个人**、**3 人及以下的营利性组织**、**非营利组织**、以及处于评估阶段且未商业使用的使用者，可免费用于商业或非商业视频制作。
- **超过 3 人的营利性公司**需购买 **Company License**。
- 禁止复制或修改 Remotion 代码以**出售、出租、许可、再许可**你自己的 Remotion 衍生品。
- npm 包元数据中 `@remotion/bundler`、`@remotion/cli`、`@remotion/compositor-*`、`@remotion/media`、`@remotion/player`、`@remotion/renderer`、`@remotion/web-renderer`、`@remotion/effects` 等 11 个包分别标注 `SEE LICENSE IN LICENSE.md`、`Unknown` 或 `UNLICENSED`（`@remotion/effects` 的 package.json 为 `UNLICENSED`，随包未见独立 LICENSE 文件）。SBOM 保守地将这 11 个包统一归类为 `Remotion License`，并保留 `dsh:declared-license` 原始值。如进行商业分发或对 `@remotion/effects` 的授权覆盖有疑问，请向 Remotion 官方确认。

> 本仓库仅在 `dependencies` 中声明调用 Remotion 渲染能力，npm tarball 不包含 Remotion 源码/二进制。若你以营利性公司身份使用本工作台的 Remotion 视频渲染功能，请自行评估并购买适用的 Company License；若计划对外提供捆绑 Remotion 的发行包或网络服务，请先取得授权。

## 4. OpenMontage 引擎、Bridge 与 AGPL-3.0

- **OpenMontage 引擎**：上游 [OpenMontageInc/OpenMontage](https://github.com/OpenMontageInc/OpenMontage) 采用 **AGPL-3.0**，固定 commit `f8caaff1a75e4ebd231748890d311dd7bed89e41`。主仓库为 MIT，**不复制**引擎源码、Skill、Schema 或 Python 环境；仅在用户显式操作安装时，由安装器把固定 commit 浅克隆到本机隔离目录（`~/.dsh/paipiange/openmontage/engines/<commit>/repo`），并使用独立 Node/Python 运行。npm 包中不包含引擎源码。
- **独立 Bridge**：AGPL-3.0 的独立私有发行单元，位于主仓库之外；MIT 主仓库仅包含协议客户端（`BridgeClient`）与协议 schema，不含 Bridge Python 实现。
- **AGPL 义务**：如你对外分发 OpenMontage 引擎、Bridge、修改版或衍生作品，必须随发行提供 AGPL-3.0 许可证、版权声明与**完整对应源码**（含修改），并保留获取/提供源码的书面说明；如把修改版作为网络服务向用户提供，须按 AGPL §13 向网络用户提供对应源码获取方式。不得把 AGPL 源码复制进 MIT 主仓库后以 MIT 发布。
- 运行时不自动跟随上游 `main`，不自动安装引擎；未安装引擎时插件既有功能照常可用。

## 5. 内嵌源码与可选组件

### 5.1 vendored dsh-video-workbench（MIT）

`src/host/videoEngine/` 从 [Merziller/dsh-video-workbench](https://github.com/Merziller/dsh-video-workbench)（MIT）vendor 而来，构建时复制到 `lib/videoEngine/`。原 `LICENSE`、`NOTICE`、`VENDOR.md` 随目录保留；本地适配 patch 记录在 `VENDOR.md`。其中 `templates/cinepulse-hub/*/cover.png` 等模板资源随 MIT 上游分发。

### 5.2 khazix-skills（MIT）

`engines/writing-styles/khazix/` 参考 [KKKKhazix/khazix-skills](https://github.com/KKKKhazix/khazix-skills)（MIT，Copyright (c) 2026 数字生命卡兹克），固定 commit `d7d6b2b20e6372e9be012d57897b7113d49b4f96`。`LICENSE` 与 `NOTICE` 随 npm 包分发（`engines/writing-styles/khazix`）；不复制上游样文、个人经历、头像或账号签名。

### 5.3 gzh-article-pipeline（MIT，源码参考）

`engines/gzh-pipeline/` 为 [lukaizj/gzh-article-pipeline](https://github.com/lukaizj/gzh-article-pipeline)（MIT，commit `bb598b8153fa0b531cf64d4de6f31c4bda7435b0`）的上游规则文件与 `LICENSE`，仅作规则参考并被 TypeScript 移植实现引用；该目录**不在 npm tarball 中**，运行时也不下载上游脚本。

### 5.4 StoryDiffusion（Apache-2.0，可选外部 Worker）

`engines/storydiffusion/` 仅提供面向 [HVision-NKU/StoryDiffusion](https://github.com/HVision-NKU/StoryDiffusion)（Apache-2.0）的可选适配说明与 `NOTICE`。本仓库与 npm 包不内置 StoryDiffusion 代码、模型权重、SDXL/PhotoMaker/自定义 LoRA 或 PyTorch 运行时；使用前请分别核验模型与服务商许可条款。

### 5.5 Lemo / lemo-opuscar（本地参考，不随仓库/包分发）

`vendor/lemo-opuscar/` 在 `.gitignore` 中被整体忽略，仅作本地参考研究，不提交到 Git、不进入 npm 包或发行产物。其 Markdown 文档/提示词为 CC-BY-NC-4.0、演示视频与图片为 CC-BY-4.0，因此严禁打包或再分发非商用素材。插件风格库仅使用仓库内原创风格定义与客观元数据，不包含 Lemo 源文件。

### 5.6 RedFox 热点数据源（外部付费 API）

热点雷达通过 [RedFox](https://redfox.hk/) 公开接口获取用户自行授权的数据：非开源数据授权、不打包上游榜单快照、不转售或聚合分发；API Key 仅保存在本机 Host 存储，不进入 Git 或日志。

## 6. 字体与素材（OFL-1.1）

- 源码仓库 `src/host/videoEngine/packages/shared/fonts/` 保留两个字体及许可：**Noto Sans SC**（`NotoSansSC-VF.woff2`）与 **Source Han Serif SC Heavy**（`SourceHanSerifSC-Heavy.woff2`），均为 **SIL Open Font License 1.1（OFL-1.1）**。完整许可文本见 `OFL.txt`，版权与范围说明见 `LICENSES.md`。
- npm 包不包含 `.woff2` 字体（`lib/videoEngine` 仅复制非 woff2 的许可/说明文件）。运行时 `ensureEngineFonts()` 按需从本仓库公开地址下载字体，**并同时下载 `LICENSES.md` 与 `OFL.txt`** 到本地缓存，四个文件均校验固定 SHA-256。
- 不打包 Windows 商业系统字体（如微软雅黑、黑体、宋体）；模板默认使用上述 OFL 字体。OFL-1.1 允许随软件分发与商业视频输出，但不得单独出售字体文件。
- 本仓库不打包音乐、音效、影视片段、模型权重或付费素材；用户上传/导入的素材及生成结果由用户确认来源与授权。第三方生成服务（Muse2API、ComfyUI、OpenAI 兼容模型、TTS、RedFox 等）的 ToS 与生成内容商用条款由服务提供方规定。

## 7. 外部工具（不随包分发）

| 组件 | 版本/许可证 | 使用方式 |
| --- | --- | --- |
| FFmpeg / FFprobe | 7.1-full_build，GPL/version3 构建（GPL-3.0-or-later） | 仅调用用户 PATH 中的外部可执行文件，不在 npm 包中分发；若再分发该二进制需自行履行 GPLv3 源码/许可义务，或改用 LGPL 构建 |
| Node.js（OpenMontage 隔离运行时） | 22.23.4，MIT | 引擎安装器从 nodejs.org 官方地址下载并校验 SHA-256 到隔离目录；不随插件包分发 |
| HyperFrames | 0.10.46，Apache-2.0 | 可选外部 CLI；当前运行时禁用且不打包。若后续启用/捆绑需重新审计依赖、字体与 NOTICE |

## 8. 安全、隐私与数据删除（参见 SECURITY.md）

- 密钥仅在 Host 侧存储，不出现在客户端 bundle/日志/仓库；`.env.example` 仅含占位符。
- 远程外发需显式授权：远程 TTS 默认关闭，需在项目设置勾选 `ttsRemoteConsent`；远程图像/视频生成在导入审核界面单独勾选确认；未授权时只允许本地/无付费路径。
- 项目删除（`mode: delete`）要求 `confirm: true` 与 `expectedRevision`，拒绝运行中任务，并在删除 SQLite 记录前安全清理项目工作区目录；归档模式保留数据。工作区路径校验拒绝符号链接/越界路径。
- 证据与日志使用虚构或合成数据；Bridge 日志脱敏，不记录密钥与完整用户内容。

## 9. 许可证文本与更新

各依赖完整许可证位于 `node_modules/<包名>/LICENSE*`；运行时依赖与内嵌组件许可文本随源码/发行包保留（根 `LICENSE`、`THIRD_PARTY_NOTICES.md`、`SBOM.json`、`src/host/videoEngine/LICENSE`、`src/host/videoEngine/NOTICE`、`engines/writing-styles/khazix/LICENSE`、`src/host/videoEngine/packages/shared/fonts/OFL.txt` 等）。依赖升级后必须执行 `pnpm audit` 与 `pnpm sbom`，并更新本文件与 `SBOM.json`。

---

*本文档仅供参考，不构成法律意见。若你对许可证合规有疑问，请咨询专业法律人士。*

## KejiCode Studio Web 补充（2027-01-02）
Web 新增上游、固定版本、代码许可与使用范围见 [studio/WEB_SOURCES.md](studio/WEB_SOURCES.md)。Web 构建产物 'licenses/' 保留移植代码与画布依赖的完整声明；不捆绑商业参考站的素材和内容。

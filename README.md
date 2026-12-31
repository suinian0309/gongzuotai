# 拍片哥工作台（paipiange）

[![CI](https://github.com/paipiange2/gongzuotai/actions/workflows/ci.yml/badge.svg)](https://github.com/paipiange2/gongzuotai/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)
[![npm](https://img.shields.io/npm/v/dsh-paipiange.svg)](https://www.npmjs.com/package/dsh-paipiange)
[![官网](https://img.shields.io/badge/官网-paipiange.com-d4a24c)](https://paipiange.com)
[![LINUX DO](https://img.shields.io/badge/LINUX%20DO-社区-orange)](https://linux.do/)

> A local-first AI content studio running as a DeepSeek Harness plugin — copywriting, images, video and Q-version comics for WeChat / Xiaohongshu / Zhihu / Toutiao, from idea to publish.

面向 DeepSeek Harness 的本地优先 AI 内容创作工作台。当前已打通原生插件入口、AI 文字/图片创作、手绘漫画工坊、专属童话书工坊、持久化后台任务、模板与提示词库、素材与备份、发布管理与工具羊毛。

## 网盘下载

GitHub 访问不便时，可通过夸克网盘获取源码压缩包：

- 夸克网盘：[gongzuotai 源码压缩包](https://pan.quark.cn/s/133dc99621de)
- 插件安装包（tgz）见 [Releases](https://github.com/paipiange2/gongzuotai/releases)

## 快速开始

### 安装（作为 Harness 插件）

**新机器首选：dsh 插件命令，务必钉版本号**

```bash
# 先启动并退出一次 Harness，初始化 desktop profile；再按 docs/install.md 配置 pnpm 11 的 esbuild 构建允许
dsh plugin --profile desktop add dsh-paipiange@0.5.6
```

也可在 Harness 插件市场（Plugin Market）搜索 `dsh-paipiange` 一键安装，或手动在 profile 的
`package.json` 声明 `"dsh-paipiange": "0.5.6"` 并把 `dsh-paipiange` 加入 `dsh.profile.bundles`。

> 新机器使用 Harness 内置 pnpm 11 时，`@remotion/bundler` 依赖的 `esbuild` 构建脚本默认被拦截，
> 会报 `ERR_PNPM_IGNORED_BUILDS`；请先在 `~/.dsh/profiles/desktop/pnpm-workspace.yaml` 增加
> `allowBuilds` 并设置 `esbuild: true`（完整步骤见 [docs/install.md](./docs/install.md)）。

> ⚠️ **四个必踩的坑，务必规避：**
>
> **1. 一定要钉版本号 `@0.5.6`，不要裸包名或 `^0.2.0`。** pnpm 的 `minimumReleaseAge`
> （默认 24 小时）会过滤「发布不足 24 小时」的版本，裸包名/范围会静默回退到旧版
> （0.2.0~0.2.3 的 `better-sqlite3` 是强依赖，缺 Python 时触发 `node-gyp` 编译失败）。
> 只有 0.2.6+ 彻底移除了 better-sqlite3 依赖（vendor 内置二进制），安装期零编译。
>
> **2. 走 npm registry 安装，绝不用本地 `file:` tarball（尤其路径含中文）。** 用
> `"file:D:/.../工作台/xxx.tgz"` 安装时，pnpm 会把中文路径 URL 编码进符号链接目录名，
> dsh 主程序 import 插件时无法解析，报 `ERR_MODULE_NOT_FOUND`，插件「只有名字、没有描述」。
> 必须用 npm 版本号走 registry（纯 ASCII 符号链接）。
>
> **3. 市场搜索务必搜 `dsh-paipiange`，不要搜裸名 `paipiange`。** 双包发布时裸名
> `paipiange` 的 client bundle 里 `__ModuleLoader__.load` 的 id 仍是 `dsh-paipiange`，
> 与 dsh 按 entry 名「paipiange」对账时 id 错配，会导致侧边栏 tab 不显示、插件无描述。
> 请优先安装 `dsh-paipiange`（id 与包名一致，正常显示）。
>
> **4. 旧版已 deprecate，但挡不住 minimumReleaseAge 门控，还是得钉 `@0.5.6`。**
>
> 若希望裸包名也能始终装到最新版，可在 Harness profile 的 `pnpm-workspace.yaml` 关闭
> 发布年龄门控：
>
> ```yaml
> minimumReleaseAge: 0            # 永久关闭门控，裸包名/范围都能追到 latest
> ```
>
> 详见 [docs/install.md](./docs/install.md)。

### OpenMontage 引擎平台支持

OpenMontage 引擎（隔离 Node/Python/Remotion 与本地渲染）按平台开放：

- **Windows x64**：首版支持，已实机 Harness Electron 验证插件安装/更新、引擎安装/取消/恢复、中文长路径、进程树取消与真实 MP4 渲染。
- **macOS arm64 / Linux x64**：实验性（尚未在对应系统实机验证），仅提供固定校验值的隔离 Node 分发配置，欢迎反馈问题，暂不作为正式支持承诺。
- **其他平台**：不支持安装 OpenMontage 隔离引擎；拍片哥工作台插件本身及既有功能仍可正常使用。

未安装引擎时，插件全部既有功能（AI 文章、公众号、手绘漫画、专属童话书、Muse 创作、爆款文章、提示词库、素材库与发布管理等）照常可用；设置面板的「OpenMontage 引擎与供应商」会显示当前平台支持级别与真实诊断。macOS/Linux 需分别在实机验证后再开放首版。

### 从源码构建

```bash
# 1. 克隆并安装依赖
git clone https://github.com/paipiange2/gongzuotai.git
cd gongzuotai
pnpm install

# 2. 本地 UI 预览（仅调试 UI，非插件入口）
pnpm dev

# 3. 构建并一键部署到实机 Harness（自动处理 native ABI）
bash scripts/deploy.sh
```

> ⚠️ 插件依赖 `better-sqlite3`（原生 addon），其 ABI 必须匹配实机 Electron 版本。请用 `scripts/deploy.sh` 一键部署，**不要**手工 `pnpm install` 覆盖。详见 [docs/native-rebuild.md](./docs/native-rebuild.md)。

## 当前已实现

- Harness Host / Client 双端源码骨架与 `cordis.patch.yml`。
- 产品品牌统一为“拍片哥工作台”，内部标识统一为 `paipiange`。
- 精简分组侧栏导航：按「创作 / 资源与资产 / 运营与发现」分为 3 组 8 项一级入口，保留「手绘漫画 / 专属童话书」独立入口，将「模板中心 / 提示词库 / 灵感中心」「创作记录 / 素材库」「发布管理 / 数据分析」收拢为页内二级 Tab，底部提供「设置中心 / 关于」紧凑入口。
- 首页暖棕金国风工作台：顶部工具条、轮播 Hero（含「在线更新」快捷检查按钮）、灵感卡、分类筛选、快捷创作、精选模板与真实最近创作记录。
- AI 文章、图片、标题、营销文案、小红书工作台界面，支持本地草稿自动保存与断点恢复。
- **手绘漫画工坊**：支持文字、图片、图文一键生成中文手绘漫画，内置 12 款画风预设与自定义画风管理、分镜编辑、中文排版合成、ZIP 导出与公众号草稿同步，并支持在线生图、ComfyUI 自定义工作流映射及本地生图串行队列（`SerialGate`）。
- **专属童话书工坊**：4 步引导创建、6 款本地主题封面、角色参考图锁定、全屏灯箱、翻页阅读器、双语翻译、本地/在线/自定义 HTTP TTS 配音、离线有声包及图文合成 PNG/PDF/HTML/ZIP 导出。
- **公众号创作工坊**：从选题到排版质检的公众号长文一站式创作（九节点流水线、手动审核闸、乐观锁编辑、9 项质检、三套排版主题、ZIP 导出与公众号草稿同步），复用现有模型与生图后端，无需安装 Python。内置「**卡神**」（`khazix`）与「**卡神和拍片哥综合**」（`khazix-paipiange`）两套独立写作风格（含篇幅档位、公开资料解读 / 已有真实实测素材证据模式、五类文章原型、四层风格质检、新建版本风格切换与同素材多风格对比），方法论参考开源项目 [KKKKhazix/khazix-skills](https://github.com/KKKKhazix/khazix-skills)（MIT License，`Copyright (c) 2026 数字生命卡兹克`），MIT 许可证与固化规则随包保留在 `engines/writing-styles/khazix/`。
- **电商带货工坊**：内置 18 大电商视觉出图工具（含 4 款本机 Canvas 零成本中文精准合成：卖点图、大促海报、9:16 抖音封面、商详参数卡）与多模型套图/试穿/场景/白底批量队列，直接复用「设置中心 → 后端管理」已配置的图片/文字 API、Muse2API 与 ComfyUI；支持商品卖点档案库（SQLite 持久化 + JSON 导入导出 + AI 提炼）、AI 3 版带货口播脚本与 3 秒钩子矩阵、合规词本地预检；成图自动入库并持久保留最近 60 条画廊记录，可一键存为创作记录、加入发布管理（自动推断小红书/抖音）或把脚本送入视频工坊新建项目。
- **模板中心、提示词库与素材库**：模板中心支持两步确认删除模板并即时同步首页；提示词库内置 1,686 条公开图片提示词（含 GPT-Image-2 案例分类），支持一键带入图像工作台；首页轮播与素材库支持 `Ctrl+V` 粘贴传图。
- **工具羊毛与关于页**：内置软件/网站/福利聚合页与「关于」页，支持 GitHub 仓库夸克网盘下载及限制仓库彩蛋解锁。
- **自定义 TTS 与多后端管理**：设置中心支持多模型后端配置、ChatGPT2API 号池预设，以及 OpenAI 兼容 / 自定义 HTTP TTS 语音后端配置与连通性测试。
- **OpenMontage 视频工坊（AI 视频工坊）**：在 `AI 视频工坊` 中提供从研究简报、创意方案与人工审批、剧本/分镜/素材、剪辑/字幕/音轨到本地渲染合成、成片质检与交付导出/素材库入库的完整流水线；支持隔离引擎安装/取消/恢复/升级/回滚、项目固定版本、项目级一致性备份恢复与安全卸载，以及 GitHub 宣传片、参考视频分析、产品演示、动画、电影短片/混合/纪录片、长视频/播客切片、口播/数字人、视频翻译与配音、批量生产、系列与模板库、高级本地多比例输出；并联动公众号工坊、手绘漫画、童话书、爆款文章与电商带货工坊创建视频草稿；长视频/播客切片与视频翻译入口支持本机离线 Whisper 转写（`faster-whisper`/`openai-whisper`/`whisper-cli`），Windows 可用 `scripts/setup-local-asr.ps1` 一键安装检测（见 [安装文档](./docs/install.md)）。详见 [OpenMontage 使用教程](./docs/openmontage/USER_GUIDE.md)。
- **Muse2API 集成（v0.5.0）**：新增「Muse 创作」中心（文生图 / 图生图 / 文生视频 / 图生视频 + 纯文本对话），并将 Muse 图片/视频后端接入公众号工坊配图、手绘漫画分镜、专属童话书插画（私有素材需作品内明确授权）与素材库「发送到 Muse 图生视频」；密钥只存本机 Host，配置教程见下方「Muse2API 后端配置」。
- **爆款文章（RedFox）**：侧栏「运营与发现」新增爆款文章入口，支持全网聚合热点与分平台热榜（快手 / 抖音 / 微博 / 百度 / B站 / 知乎 / 今日头条；小红书因上游数据异常暂未展示），数据仅保存在本机 SQLite 缓存；浏览、搜索、首页组件与公众号工坊的「爆款文章」来源一律只读缓存、绝不自动扣费，刷新与测试必须用户确认且受每日调用预算保护；支持收藏选题、备注与一键转为公众号创作项目（幂等，不自动生成/配图/同步微信）；新增「爆款搜索」栏目：按公众号 / 小红书平台、时间范围（近 1/7/30 天或指定起始日）与关键词（可留空）搜索爆款文章，每次查询与小红书翻页按调用计费且须确认、结果仅本次展示不写入缓存，支持分页、相关搜索词与 CSV/JSON 导出；新增「爆款榜单」栏目：公众号（10W+ 阅读 / 原创爆款 / 综合实力 / 阅读增长 / 头条增长）与小红书（日榜 / 七日榜 / 黑马榜）8 张榜单，只读本地缓存、首次加载与刷新须确认计费；账号二级视图支持公众号 / 小红书账号搜索与作品列表（按调用计费且须确认）；榜单与作品条目可「存为灵感」沉淀到灵感中心「热点收藏」，同一来源幂等去重；新增「内容拆解」面板：公众号单篇全文 / 小红书笔记详情（评论抓取与视频转文字入口暂隐藏），支持一键转公众号工坊；首页「创作灵感」卡片新增跳转爆款文章按钮，所有二次确认弹窗支持 Enter 快捷确认。配置与费用说明见下方「爆款文章（RedFox）数据源」。
- 页面导航、侧栏折叠、移动抽屉、搜索、灵感切换、Toast、表单校验反馈、375px 至桌面宽度响应式适配、键盘焦点与减少动画支持。
- 首页最近创作、创作记录搜索、继续编辑、归档、恢复与永久删除；手动草稿复制与 Markdown 导出，未配置模型时不伪造 AI 结果。
- 本地待发布清单和基于真实草稿状态的数据统计；发布管理保存操作历史、微信 `media_id`、失败原因、重试次数、状态刷新、版本快照与发布前检查；支持公众号 / 小红书 / 抖音 / 知乎 / 头条号平台适配文案、标题长度适配、共享合规词预检，并可为小红书（3:4）/抖音（9:16）生成暖棕金文字封面与适配文案 ZIP 导出包。
- Host 侧 SQLite v39 schema（支持从 `v0.3.13` 等旧库无损自动迁移）、跨平台私有数据目录、持久化生成队列（跨页面/重启继续、并发限制、暂停/继续/取消、指数退避重试）与一致性备份恢复。
- 真实插件 `apply()` 端到端回归覆盖 Harness 鉴权、路由、SQLite 迁移、生成队列重启恢复、童话书与手绘漫画完整链路，以及公众号创作工坊流水线冒烟测试（九节点推进、手动审核、乐观锁、暂停恢复、失败重试）。

## OpenMontage 视频工坊（AI 视频工坊）

OpenMontage 引擎为可选能力：未安装引擎时插件既有功能照常使用。Windows x64 首版支持；macOS arm64 / Linux x64 实验性（未实机验证）；其他平台不支持安装隔离引擎。

- **安装引擎**：进入「拍片哥工作台 → AI 视频工坊 → 设置中心 → OpenMontage 引擎与供应商」，确认平台支持后点击「确认安装引擎」，按进度完成固定 commit 仓库、隔离 Node/Python 与合成器依赖安装；全程不修改系统全局 PATH，可取消与重试。
- **配置模型**：沿用「设置中心 → 后端管理」中已有的文字/图片 API、ComfyUI、TTS、Muse2API 配置；OpenMontage 面板只复用配置 ID、不展示密钥，并给出真实能力快照与依赖缺口。
- **生产流程**：新建视频项目 → 生成研究简报与创意方案 → 人工批准并显式选择渲染运行时 → 逐阶段生成剧本/分镜/素材/剪辑 → 本地渲染合成与质检 → 预览、导出 MP4/SRT/封面/ZIP 并无损导入素材库。审批前不会推进下游或发起付费资产调用。
- **快捷入口**：GitHub 宣传片、参考视频分析、产品演示、动画、电影短片/混合/纪录片、长视频/播客切片、口播/数字人、视频翻译与配音；跨工坊可从公众号定稿「生成视频」、手绘漫画「生成动态漫画」、童话书「生成动画故事」、爆款文章「转解说视频」创建草稿（只建草稿，不修改原文，不自动扣费）。
- **批量与模板**：批量生产支持并发上限 1–8、预算隔离与人工审批阻塞；系列与模板库支持版本化模板与可复用资产。
- **生命周期**：设置面板提供引擎升级（staging 原子切换）、上一版本回滚、项目备份恢复（自动 `pre-restore` 安全备份）、安全卸载（默认仅移除隔离引擎，保留项目/导出/备份/源素材）。
- **真实演示与截图**：真实界面见下方「界面预览 · OpenMontage」；真实成片抽帧见 [rendered-frame-01-hook.jpg](./docs/screenshots/openmontage/rendered-frame-01-hook.jpg) 与 [rendered-frame-04-climax.jpg](./docs/screenshots/openmontage/rendered-frame-04-climax.jpg)；真实本地渲染 MP4（合成测试源，非 AI 生成内容）见 [aspect-9x16-720x1280.mp4](./docs/openmontage/evidence/T54/real-mp4/aspect-9x16-720x1280.mp4) 与 [preview-320x180.mp4](./docs/openmontage/evidence/T54/real-mp4/preview-320x180.mp4)。
- **完整教程、费用/许可与故障排查**：见 [docs/openmontage/USER_GUIDE.md](./docs/openmontage/USER_GUIDE.md)、[docs/install.md](./docs/install.md)、[docs/troubleshooting.md](./docs/troubleshooting.md)。
- **最终验收与交接**：见 [docs/openmontage/ACCEPTANCE.md](./docs/openmontage/ACCEPTANCE.md) 与 `docs/openmontage/evidence/T60/COMMANDS.md`（流水线验收矩阵、候选包与可复现命令）。
- **许可边界**：插件与 npm 包为 MIT，不含 OpenMontage AGPL-3.0 源码/Bridge 或 Python venv；引擎仅由用户显式安装到本机私有目录独立运行。详见 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md) 与 [SBOM.json](./SBOM.json)。

## 界面预览

首页（暖棕金国风主题，本地优先）：

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/home-hero.jpg" alt="首页 · 创作灵感" width="100%"></td>
    <td align="center"><img src="docs/screenshots/home-banner.jpg" alt="首页 · Banner" width="100%"></td>
  </tr>
  <tr>
    <td align="center" colspan="2"><img src="docs/screenshots/home-inspiration.jpg" alt="首页 · 灵感卡" width="100%"></td>
  </tr>
</table>

OpenMontage / AI 视频工坊（真实 Windows x64 Harness 验收截图，虚构项目）：

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/openmontage/edit-compose-r4-1280.png" alt="AI 视频工坊 · 剪辑与本地合成" width="100%"></td>
    <td align="center"><img src="docs/screenshots/openmontage/delivery-ready-1280.png" alt="AI 视频工坊 · 成片交付就绪" width="100%"></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/openmontage/delivery-exported-1280.png" alt="AI 视频工坊 · 成片导出完成" width="100%"></td>
    <td align="center"><img src="docs/screenshots/openmontage/rendered-frame-01-hook.jpg" alt="AI 视频工坊 · 真实成片抽帧" width="100%"></td>
  </tr>
</table>

## 当前边界

- 视频创作不调用付费文生视频供应商：可用本机 ComfyUI / LLM+无头渲染的本地路线、OpenMontage 本地流水线，或用户自建的 Muse2API 服务；OpenMontage 引擎为独立 AGPL-3.0 组件，需用户显式安装且不随 npm 包分发；本地渲染参考开源插件 [dsh-video-workbench](https://github.com/Merziller/dsh-video-workbench)。
- 爆款文章依赖外部付费数据源 RedFox（用户自行开通并配置密钥），数据仅保存在本机 SQLite 缓存；浏览、搜索与首页组件一律只读缓存、绝不自动扣费，刷新与测试必须用户确认且受每日调用预算、冷却时间与全局并发保护。未配置密钥时爆款文章显示引导与禁用状态，不影响工作台其他功能。
- 微信公众号只同步到草稿箱；最终群发仍由用户在公众号后台确认。
- 为保护隐私，发布重试不会把图片 Base64 或第三方凭证写入数据库；已处理的图片仅在当前面板会话内缓存，用于失败后免重传的断点重试，关闭面板即释放。

## 本地开发

```bash
pnpm install
pnpm dev
```

本地预览页只用于 UI 开发，不替代 Harness 原生插件入口。

站内静态数据同步（`ai_prompt_ppg` 变更后按需执行并提交数据改动）：

```bash
pnpm sync:prompts        # 同步提示词库（支持 --source <目录> 或 --online）
pnpm sync:welfare        # 同步工具羊毛数据集
pnpm sync:about:github   # 同步关于页 GitHub 仓库列表（保留夸克网盘链接映射）
```

安装、升级与卸载见 [docs/install.md](./docs/install.md)。

## 部署到实机 Harness（重要）

本插件依赖 `better-sqlite3`（原生 addon），其实机运行时为 Electron，
**ABI 与开发机标准 Node 不同**。每次改代码后，请勿手工 `pnpm install` 或
`cp` 覆盖（会破坏 native 依赖的 ABI），统一用一键部署脚本：

```bash
bash scripts/deploy.sh
```

脚本会自动完成：探测实机 Electron 版本 → 构建打包 → 针对该版本重编译
`better-sqlite3` → 同步 native 二进制 + 补齐 `bindings`/`file-uri-to-path`
→ 更新插件产物 → 用实机 Electron 实测自校验。详细原理见
[docs/native-rebuild.md](./docs/native-rebuild.md)。

遇到安装、ABI、路由 401、视频生成等问题，先查 [docs/troubleshooting.md](./docs/troubleshooting.md)。

## Muse2API 后端配置

[Muse2API](https://github.com/paipiange2/muse2api) 是部署在用户自己机器（或自有服务器）上的开源多模态网关，工作台把它当作一类可选后端接入。所有请求由 Host 发送，密钥不进入浏览器代码。

> **说明**：Muse2API 是独立运行的服务器代码，本插件只是它的客户端，不包含、也不托管服务端。获取方式：
> - **服务端源码**：[github.com/paipiange2/muse2api](https://github.com/paipiange2/muse2api)（可 Fork 后按仓库说明自行部署）
> - **一键安装 exe 与工作台源码**：[夸克网盘](https://pan.quark.cn/s/45db6a9f9140)

1. **部署服务**：按 Muse2API 仓库说明在本机或自有服务器启动服务，默认监听 `http://127.0.0.1:18610`。本地服务不必暴露到公网；若使用反代，请配置 HTTPS 并限制来源。
2. **添加后端**：设置中心 → 后端管理 → 新增，类型选择「Muse2API」，填写 Base URL（可带或不带 `/v1`，会自动规范化）与 API Key。
3. **连接测试**：点「测试连接」。工作台调用 `GET /v1/models` 校验密钥与服务可达性，不会消耗生成额度，并区分 401/403/404/断网给出可操作提示。
4. **能力开关**：按服务实际能力勾选图片、视频、对话。未开启的能力在界面中显示禁用状态与原因，不会静默回退到其他供应商。
5. **选择使用**：以下入口会出现在配置里启用了对应能力的 Muse 后端（需手动选择，不会被自动兜底选中）：
   - **Muse 创作**：文生图 / 图生图 / 文生视频 / 图生视频 + 纯文本对话；
   - **AI 图像工作台 / 视频创作**：模型选择器中的 Muse 后端；
   - **公众号工坊**：文章配图与封面；
   - **手绘漫画工坊**：分镜按页多图（失败单页可重试）；
   - **专属童话书**：插画与角色验证（私有素材外发前必须在作品中勾选「发送到 Muse 远程服务」授权）；
   - **素材库**：图片卡片的「Muse 视频」按钮，以该图为参考生成视频。
6. **隐私提示**：素材一旦发送到远程 Muse 服务即离开本机；童话书默认拒绝外发私有素材，素材库发送前会提示确认。生成结果是真实任务产物，同一提示词秒回可能是服务端缓存命中，属正常行为。

## 爆款文章（RedFox）数据源

爆款文章通过 [RedFox](https://redfox.hk/) 的公开热点接口获取全网聚合热点与分平台热榜（快手 / 抖音 / 微博 / 百度 / B站 / 知乎 / 今日头条；小红书因上游数据异常暂未展示），需用户自行在 RedFox 开通服务并获取 API Key。所有请求由 Host 发送，密钥不进入浏览器代码。

1. **配置密钥**：设置中心 → 爆款文章（数据源），填入 RedFox API Key 并点「测试连接」（测试会产生 1 次调用，界面会先确认）。
2. **费用保护**：每次刷新、榜单加载、账号搜索与作品列表都会先弹窗说明可能产生费用；爆款文章受每日调用预算（默认 20 次，可调）、60 秒冷却、缓存 TTL（默认 30 分钟）与全局并发限制保护，预算耗尽或余额不足时给出可操作提示，不自动重试。
3. **只读缓存**：热点与榜单数据保存在本机 SQLite，浏览、搜索、收藏、首页「爆款文章」组件与公众号工坊的「爆款文章」来源一律只读缓存，绝不自动扣费；刷新与测试是热点/榜单的计费入口，账号搜索与作品列表按调用计费且结果不写缓存。
4. **爆款榜单**：公众号（10W+ 阅读 / 原创爆款 / 综合实力 / 阅读增长 / 头条增长）与小红书（日榜 / 七日榜 / 黑马榜）8 张榜单，切换只读本地缓存，首次加载与刷新须确认；头条增长为周榜（每周一 16:30 更新），其余榜单按各自更新时间提示。
5. **存为灵感**：榜单条目与账号作品可「存为灵感」，沉淀到灵感中心「热点收藏」；同一来源重复保存幂等返回原记录，可从灵感中心直接进入创作或删除。
6. **写公众号联动**：爆款文章内可将任意热点一键转为公众号创作项目（自动写入选题、摘要与来源链接，幂等；不自动生成正文、配图或同步微信草稿）。
7. **单篇内容拆解**：榜单条目与账号作品可打开「拆解」面板，按需获取公众号单篇全文（有链接走实时全文、仅编号走优质库）或小红书笔记详情，支持查看原文、存为灵感与一键转公众号工坊（正文仅作为改写参考注入「补充要求」，不自动生成）；评论抓取与视频转文字入口当前暂隐藏（底层能力保留）。
8. **隐私提示**：关键词与榜单数据是公开热点信息，仅在本机缓存展示，不上传额外个人信息；RedFox 的服务条款与授权范围请以 RedFox 官方说明为准。

## 验证

```bash
pnpm typecheck
pnpm test
pnpm build
```

构建输出：

- `dist/`：本地 UI 预览产物，不发布为插件。
- `lib/index.js`：Host 模块。
- `lib/client.js`：Client 模块。

UI 验收同时覆盖 1280×774、390×844 和减少动画模式。开发预览中的草稿只写入浏览器 `localStorage`，不会进入仓库；正式数据仍需在验证 Harness 认证与运行时契约后迁移到 Host SQLite。

## 隐私与安全

请遵守 [AGENTS.md](./AGENTS.md)：不要提交密钥、个人信息、真实业务数据、数据库、上传素材、日志或本地敏感配置。模型凭证只能由后续 Host 适配层安全读取，不能进入浏览器代码或 Git 历史。

## 常见问题（FAQ）

<details>
<summary>安装后插件不生效 / 路由报错？</summary>

多为 `better-sqlite3` 的 ABI 与实机 Electron 不匹配导致。请改用 `bash scripts/deploy.sh` 重新部署，它会自动探测 Electron 版本并重编译 native 依赖。详见 [docs/native-rebuild.md](./docs/native-rebuild.md)。
</details>

<details>
<summary>为什么不能直接 `pnpm install` 后覆盖到实机？</summary>

实机 Electron 的 ABI 与开发机 Node 不同，直接 install 会把 native 依赖编译成错误 ABI，导致插件启动崩溃。统一走部署脚本。
</details>

<details>
<summary>AI 视频生成怎么用，会不会调用付费文生视频？</summary>

AI 视频工坊接入 OpenMontage 本地知识视频流水线：先在「设置中心 → OpenMontage 引擎与供应商」确认平台支持并安装隔离引擎，再复用已有模型后端，按研究方案审批 → 剧本分镜素材 → 剪辑合成 → 成片质检 → 交付导出逐步推进。也支持本机 ComfyUI、LLM 编写动画 HTML → 无头浏览器逐帧截图 → FFmpeg 合成（参考 [dsh-video-workbench](https://github.com/Merziller/dsh-video-workbench)）与用户自建的 Muse2API 服务。页面、本地渲染、导出与入库不自动发起付费调用，远端模型/素材生成需人工审批与显式授权。完整步骤与故障排查见 [OpenMontage 使用教程](./docs/openmontage/USER_GUIDE.md)。相关第三方组件许可见 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)。
</details>

<details>
<summary>OpenMontage 引擎需要单独装 Python 或 Node 吗？卸载会删项目吗？</summary>

不需要全局安装 Node 22 或修改系统 Python：安装器会在插件私有目录下载校验隔离 Node，并用 `uv` 或 Python 3.11 创建隔离 venv（需要本机有 `git`、`uv` 或 Python 3.11、`ffmpeg`/`ffprobe`）。默认卸载只移除隔离引擎，保留项目记录、项目目录、导出成片、备份与素材库源素材；只有确认弹窗中显式勾选的清理项才会删除。详见 [docs/openmontage/USER_GUIDE.md](./docs/openmontage/USER_GUIDE.md)。
</details>

<details>
<summary>我的 API Key 会泄露吗？</summary>

不会。密钥只保存在本机 Host 侧，前端拿不到明文；仓库也不允许提交任何密钥、个人信息或真实业务数据，见 [AGENTS.md](./AGENTS.md)。
</details>

## 架构

整体为 Host / Client 双端结构，架构图与数据流见 [docs/architecture.md](./docs/architecture.md)。

## 技术方案与贡献

- 代码结构与数据流见 [docs/architecture.md](./docs/architecture.md)。
- 未来规划见 [ROADMAP.md](./ROADMAP.md)。
- 模板结构、占位符语法与贡献方式见 [docs/templates.md](./docs/templates.md)。
- 想贡献代码请先读 [CONTRIBUTING.md](./CONTRIBUTING.md)。
- 发现漏洞请查看 [SECURITY.md](./SECURITY.md)。
- 第三方依赖许可见 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)，机器可读物料清单见 [SBOM.json](./SBOM.json)。

## 友情链接

- **拍片哥AI 官网**：[paipiange.com](https://paipiange.com)
- **LINUX DO 社区**：[![LINUX DO](https://img.shields.io/badge/LINUX%20DO-社区-orange)](https://linux.do/)

## Star History

<a href="https://www.star-history.com/?repos=paipiange%2Fgongzuotai&type=date&legend=top-left">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=paipiange2/gongzuotai&type=date&theme=dark&legend=top-left" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/chart?repos=paipiange2/gongzuotai&type=date&legend=top-left" />
   <img alt="Star History Chart" src="https://api.star-history.com/chart?repos=paipiange2/gongzuotai&type=date&legend=top-left" />
 </picture>
</a>

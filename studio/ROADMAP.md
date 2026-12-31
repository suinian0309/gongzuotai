# Kejicode Studio 完整整合路线图（2026-12-31）

> 目标不是三种生成按钮的套壳。将原版工坊的内容生产流程与 Prompt Gallery 的高密度灵感工具整合成跨平台工作台，同时保持 Kejicode 中转站独立。本文以原版 `paipiange2/gongzuotai@0467143`、`lukaizj/prompt-gallery` 官方公开源码/README/数据索引、当前 fork 的 `8b17324` 为基线。本轮是 P0 后的第一批专业工作台升级，不等同于完整原厂引擎迁移。

## 1. 两个上游及授权边界

- [paipiange2/gongzuotai](https://github.com/paipiange2/gongzuotai)：MIT（保留 LICENSE、作者和 THIRD_PARTY_NOTICES）；原版前端 React18/TypeScript、Host Cordis4.1/Node、SQLite 原生绑定、GenerationQueue、Remotion/FFmpeg/OpenMontage、多后端、部分外部平台 API。原版 DSH 按插件注入布局、宿主路由和存储；独立 Windows/Electron 可以适配一套本地 Host，但 Android WebView 不可直接运行 Node/BetterSQLite3/Remotion。
- [lukaizj/prompt-gallery](https://github.com/lukaizj/prompt-gallery)：软件及关联文档 MIT，但其 README 明确整理的原图、提示词、元数据的二次分发及商业使用需要确认相关权利。当前目录 27,036 条=7,564 curated+19,472 OpenNana，14 大类/100 小类，官方统计 27,034 条有全文。CSV 全量是轻量元数据，不是27k完整提示词。完整全文分片需要用户按权利范围显式导入。我们只迁移功能与数据格式，用户选择自己授权的数据文件、本地预览，不自动抓图、不批量打包第三方原始图片、不把账号或凭据传给第三方。

## 2. 平台架构与信息布局

| 层 | 桌面 Windows | Android | DSH |
|---|---|---|---|
| 专业共享界面 | 左侧分组功能、中央创作画布/项目、右侧参数面板、顶部状态与连接；本轮重构 | 首页/项目/作品/任务底栏，更多功能抽屉；紧凑表单 | 相同界面保留原版工坊入口，不删除原模块 |
| 统一项目、阶段、资产与任务 | 本地 IndexedDB，现有生成 relay，项目/阶段与实际产物关联、显式查询 | 同样流程（WebView DOM storage） | 同样共享工作台；原版 SQLite 库仍独立 |
| 通用模型 | API Key 会话内存，模型列表与名称提示分类、显示全部、用户显式生成 | 同上，HTTPS 原生桥 | 现有 Host relay |
| 原厂应用能力 | 后续搭建经授权、仅 loopback 的 Host adapter；复用原版 API契约和SQLite、队列 | 优先复用无宿主 UI/本地 Canvas；重型工作流需授权桌面 Host，不假装手机本地运行 | 原版入口可访问，插件实际装机仍需验收 |
| 外部服务 | 不自动启用、用户选择账户与权限；真实发布和模型调用另验 | 同上 | 同上 |

## 3. 原工坊逐模块整合矩阵

| 模块（实际源码） | 原版功能及依赖 | 当前独立共享端/本轮 | 后续复用与可验证验收 |
|---|---|---|---|
| 首页/创作入口 `HomePage / CreateHub / chrome / PaipiangeRoot` | 12 StudioId、19 PageId、模板、灵感、轮播、最近项目，Host 读取 | 专业首页、7项目工坊、快捷创作、近期项目、真实本地统计；DSH保留完整原版入口 | P1继续原版导航一致性、模板管理、动态最近项目；1280/390真实点击 |
| 写作/标题/营销/小红书 `StudioPage / MarkdownEditor / GroupedModelPicker / ContentInspectionPanel` | 生成、改写、引用、内容检查、分组模型、队列和 SQLite | 通用写作、模型分类、结果保存，项目阶段执行；缺富文本改写/版本/质检 | P1复用纯编辑组件；P2映射Host队列。合成多轮编辑、版本回退、导出与失败提示 |
| 图片/视频生成 `ImageGenPanel / textgen,imagegen,video.* routes` | 参考图、多后端、批量、暂停恢复、ComfyUI/Muse/Remotion | 通用文字/图片、multipart参考图编辑、视频创建/GET恢复；本轮真实任务历史和项目关联。仍非多路队列/批量 | P1多资产联动、P2多任务Host队列、P3引擎。检查重启、重复请求、失败/取消、平台授权 |
| 多页图文 `GraphicStudioPage / GraphicSessionRepository` | 分页分镜、逐页提示词/编辑、恢复、ZIP | 本轮7工作流之一：创作目标→分镜→封面/插图→检查，逐阶段可编辑/关联作品。无自动排版/逐页ZIP | P1移植原版纯分镜和页面数据结构、导出；P2接图像队列。逐页增删、恢复与ZIP内容检查 |
| 公众号 `GzhStudioPage / GzhWorkspace / GzhPipelineService / GzhRepository / WechatPublishService` | 选题、风格、正文、版本、质检、排版、热文、定时、草稿/发布 | 选题/大纲/正文/封面/配图/审核可执行阶段；没有自动排版、版本、微信发布 | P1正文与样式离线预览/HTML导出；P2真实状态机；P3账号与草稿发布需明确授权 |
| 电商 `EcomStudioPage / localCompositor / EcomToolPreview` | 18类视觉、商品档案、脚本、合规、素材合成、接视频 | 商品/用户/卖点/主图/详情/视频脚本等项目阶段；不宣称18种视觉工具已经实现 | P1优先复用纯 Canvas localCompositor、商品表单、多模板、合规提示；验收导出像素/尺寸及Mock生成 |
| 漫画 `ComicStudioPage / ComicEditor / ComicEngineSettings / ComicPreview` | 多源/风格/角色、分镜、ComfyUI/StoryDiffusion、批量/合成、导入导出 | 人物设定、故事、分镜、逐阶段生成提示，缺原引擎、分格渲染与项目导出 | P1角色/分格编辑，P2批量队列，P3设备引擎；人物一致性、失败重试、导出 |
| 童书 `StorybookPage / StorybookSetup / Editor / shared/storybook` | 角色、封面、分页面、插图估算、编辑、视频导出 | 受众/故事/角色/封面/插画/评审阶段；缺真实逐页编辑和封面锁定 | P1复用共享类型与预设、逐页本地编辑，P2接Host。分页、锁定、更换角色、估算与导出 |
| Muse `MuseStudioPage / MuseTaskService / MuseApiClient` | 文生/图生图/视频/对话，原生能力、续任务、模板 | 本轮 Muse 风格工作流，走自有兼容API，非真实 Muse2API | P2用 Mock 验证真实能力契约，P3用户授权单独接入；不使用未授权 Cookie |
| 专业视频 `VideoStudioPage / OpenMontageStageQueue / EngineManager` | 研究、方案、剧本、镜头、素材、剪辑、渲染、成本、诊断、交付，漫画/童书/公众号、热点、GitHub、参考、屏幕、动画、媒体、口播、本地化等专项 | 本轮视频流程项目+原有生成视频接口与恢复；没有时间线、合成、配音/字幕、原引擎 | P1镜头与素材规划、本地导出；P2Host项目库；P3Windows/DSH引擎探针、实机合成与渲染，Android远程受控 |
| 作品、素材、发布、数据 `HistoryPage / AssetsPage / PublishQueuePage / AnalyticsPage` | CRUD、标签、回收站、发布排期、重试、状态统计；Host各Repo与导出 | 本轮本地作品筛选、关联项目、导出、任务状态日志；并非原版素材库或发布状态机 | P1素材上传/标签/版本/本地可恢复删除与导出；P2原版存储兼容；P3授权发布，不自动发 |
| 模板、提示、灵感、工具福利、热点 `TemplateManager / PromptLibraryPage / InspirationPage / HotSpotPage / ToolWelfarePage` | 目录、模板使用/导入导出、灵感CRUD、公开素材、AIHot/TopHub/RedFox热点账号/评论/草稿 | 已接原版1145+541，外部图库升级见下一矩阵；缺热点与原版原生模板管理 | P1目录/收藏/标签/引用，P2原版Host数据，P3公开热点只读来源与版权、账户授权 |
| 设置/更新/备份 `BackendManager / WechatSettings / ThemeSettings / HomeCarouselSettings / BackupSettings / UpdateCheck / OpenMontageSettingsPanel` | 多供应商、模型探针、主题、轮播、存储备份、平台账户、更新 | 网关与模型列表、会话Key、本地作品/项目；缺多后端真实配置/备份恢复和更新 | P1偏好与本地导出恢复；P2 Host管理与受限配置；P3实际发布/更新之前独立验收

## 4. Prompt Gallery 功能矩阵

| 上游功能 | 本轮整合状态 | 限制/验收 |
|---|---|---|
| 27,036 总索引、CSV、7,564 curated、OpenNana 分片、单条 TXT | 本地用户显式导入 CSV 元数据与 JSON 分片、多文件合并/同 ID 补全文/去重 | 元数据没有全文时标明，不伪造；不自动抓取远程图片或全量同步 |
| 14大类、100小类、模型/画幅/来源、关键词及同义词、多维筛选 | 新图库本地筛选、搜索、排序、分页 | 原版1145+541仍按需加载；自动筛选不能替代用户许可 |
| 随机漫游/换一批/收藏/使用历史 | 本地随机、历史、持久化收藏 | 无网络；关闭/重启后验证 |
| 提示词全文、参数变量、复制、TXT、相似推荐 | 详情编辑、变量默认/替换、单条与收藏导出、同类推荐 | 相似推荐为本地规则，不宣称语义模型 |
| 瀑布流、真实预览、索引懒加载、SW缓存 | 本地授权图片预览、分页/懒加载、IndexedDB；不自动缓存外部图 | 用户自选图片及元数据；来源归属清楚，后续合法远程预览需明确授权 |
| 全量自动更新/快照/哈希校验/官网离线 SW | 尚未迁移官网同步与 SW 机制 | P2建设显式版本更新、输入清单/哈希校验，保留现有用户收藏；不把不明图片打包

## 5. 分期与每期验收

**第一批（本轮，专业工作台底座）**：导航/首页/项目工坊7类、项目与阶段持久化、手动编辑与生成器执行、实际作品关联、资产筛选、任务历史及视频主动恢复、全新提示词中心。必须用打包 Electron mock 实际入口验收“创建项目→编辑阶段→生成→工作流完成/可撤销→查作品与任务→重启后保持”，1280×800、390×844 实际截图。已知真机 Android 与 DSH 安装阻点需列出。

**第二批（原版可独立复用的专业编辑器）**：移植原版真正的页面组件/共享类型（不是继续加入口）：电商本地合成与商品档案、图文分页、公众号富文本样式和真实HTML导出、童书逐页/漫画分格、视频镜头与故事板、素材标签/本地版本、项目导出及恢复。验收逐模块输入/导出/断电恢复；每项实际产物可打开，移动/桌面交互都通过。

**第三批（共享受控 Host 与完整队列）**：将原版宿主路由/SQLite仓库/GenerationQueue 抽成同契约Host adapter，Node/Electron本机仅 loopback 受限接口，原DSH可复用，Android选择授权主机。验证本地权限、独立数据目录和备份恢复、并发、暂停/恢复/取消/重复提交、跨项目隔离，不暴露公网、密钥不上 Git。

**第四批（引擎与发布/平台）**：Windows/DSH 实机 OpenMontage/FFmpeg/Remotion、ComfyUI、音频/字幕/渲染，Android受限远程工作流；微信草稿/发布、真实 Muse/热点数据和账号仅在用户确认后接入，真实生成与计费使用专用测试账户，公开工具来源与版权校验。完成原版全量功能验收前不称全量迁移完成。

## 6. 当前明确边界

本轮不涉及正式 Sub2API 生产A/B或主分支；不调用真实付费模型、支付、发布服务或未授权账号。DSH 原版路径必须保持可访问，独立 Windows/Android 不以增加菜单代替原版引擎。所有改动只同步 `studio/multiplatform` 开发分支。构建产物、预览截图留在本地忽略目录；不上传构建缓存、测试数据或个人密钥。
## 7. 本轮实际验收记录与产物

- 30/30 针对性离线测试通过（5 个真实源码文件，排除旧归档重复用例）（含 4 个工作流、8 个图库、项目/任务/作品持久化与 API mock）；全项目 TypeScript 通过。
- Windows Electron 最终打包入口验证：主页7工坊，项目建立、阶段提示词修改、用户显式连接/选择模型并发送合成请求、阶段自动完成及作品关联、作品筛选、任务日志完成；重启后项目/阶段/作品/任务仍在，重启不会自动调用生成接口。此前P0写作/生图/编辑/视频自动GET与恢复流程也在最终一轮视觉修正前的同功能构建验收通过；最后 R2 仅修正图库 CSS/移动展示，并复跑专业链与图库真实截图。
- 1440×960 桌面与390×844 移动布局截图均来自本次打包应用真实渲染，而非效果图；移动截图是共享前端视口验收，不能认作安装在真机 Android。
- Windows 图库独立入口验证：原版1145+541、3 条合成 CSV 与同 ID JSON 补全文、分类/子类/画幅和中英搜索、变量修改应用、收藏/历史重启、用户本地图预览；无外部访问及实际生成费用。
- DSH 最终 client 4.91 MiB / 7MiB 限值通过，插件打包通过；此前实际隔离 DSH 安装因官方 npm 下载失败尚未完成，当前使用的 DSH 桌面 profile 未动。
- Android debug APK 编译、v3签名验证通过；ADB 未发现实体设备，本轮未宣称真机安装或真实模型能力已验收。
- 实际视觉检查发现并修复图库卡片公共 flex 竖排与移动已选项目阶段优先显示问题，修正后重新构建、截取并检查。
- 测试范围修正：Vitest 默认发现路径意外重复扫描本地 .artifacts 中旧版基线导出目录，不可将混合统计视作本轮全量测试结果。已在 Vitest 中仅排除生成的 .artifacts 目录，原有真实源代码测试与默认排除均保持。修正后发现225个真实源码测试文件、归档路径0；30/30针对性用例复跑通过。混合全量的原始统计不作为当前版本总数；按日志剔除归档路径后，当前源码19个失败标识与上一版基线19个逐项一致、差集0，不能称原工坊全量通过。

本地预览图：`.artifacts/professional-preview/01-dashboard-desktop.png`、`02-writing-desktop.png`、`03-project-desktop.png`、`04-assets-desktop.png`、`05-tasks-desktop.png`、`06-dashboard-mobile.png`、`07-project-mobile.png`、`08-gallery-desktop.png`、`09-gallery-mobile.png`。用户可在本机直接打开；不将截图、安装包或测试profile加入Git。

| 最终 R2 本地文件 | 字节 | SHA256 |
|---|---:|---|
| .artifacts/Kejicode-Studio-win-x64.zip | 162641693 | dcd8ef97a0985c8785dfafcd185a8372c3d41a4e37cb2eda6128e34d4fb3bc07 |
| .artifacts/Kejicode-Studio-debug.apk | 4162297 | 89579d613f0a7a7420f4a7558f53eb78c776e464da26583fe2bd962a3196e8a2 |
| .artifacts/professional-next-r2/dsh-paipiange-0.5.5.tgz | 23389616 | 1e5f538700356f54a49fe808c1f7e4d7161ff086e0dd9ad972cb0c7844469e59 |

Windows 免安装入口：`.artifacts/professional-windows-r2/Kejicode Studio.exe`。前一版包留在 `.artifacts/pro-baseline-8b17324`。

可复现脚本 `studio/tests/windows-pro-smoke.cjs`，依赖 Playwright Core（环境变量 STUDIO_PLAYWRIGHT_CORE 指向安装模块目录），通过 STUDIO_ELECTRON 指向 R2 对应 exe（不需要真实 Key）。所有测试 profile 及截图在 .artifacts。

## 8. P1 第一批实际落地（2026-12-31）

在 ac91f84 基础上新增电商本地Canvas/商品档案、多页图文页面排版/HTML&JSON、公众号Markdown排版/历史版本/HTML&Markdown&JSON、视频分镜列表与时间线/参考图/版本/CSV&JSON。统一项目文档和跨端文件保存入口；完整专注编辑区。实际Windows入口、8个真实导出文件、四项目重启恢复、移动端响应式、52/52定向与TypeScript/Vite/Android/DSH包均验收。完整源码回归1693项，1654通过/18既有失败/21跳过，另外1文件加载失败；与旧基线19标识差集0。详见 [P1_HANDOFF.md](P1_HANDOFF.md)，其中区分未接的漫画、童书、全Host队列与重型视频引擎、真实支付调用和真机验收。本阶段不是原版完整功能终点。

## 9. P2 第一批功能开发（2026-12-31）

基线已包含上游v0.5.6与P1b，最新新增共享素材选择、项目稳定目标/回填、漫画/童书/图文批量缺图、商品五套图、持久化用户确认后派发的图片/文字队列，以及 B 原生 Windows 账户只读 OAuth/余额面板。用户明确要求先开发后验证。本轮不做全面联调或打包，详细范围、限制与下一步见 [P2_HANDOFF.md](P2_HANDOFF.md)。剩余：统一原Host/SQLite、异步视频批队列、Muse与其余原版功能、图文图片ZIP、Android和DSH账户回调、三端运行验证。

### P2 第二批（源代码阶段）

继续接续 ab40b67：新增上游异步视频ID持久化、显式GET查询与分镜作品ID回填；接入 DSH 现有认证Host的专用SQLite版本化工作区、CAS冲突及独立本地恢复副本；DSH B OAuth在明确本机Origin+Host信任门禁下启用，Android待站点验证专属 HTTPS App Link，目前禁用。边界与下一步见 [P2_HANDOFF.md](P2_HANDOFF.md) 和 [ANDROID_OAUTH.md](ANDROID_OAUTH.md)。不改站点、不触发真实付费，不将源代码check称为三端验收。

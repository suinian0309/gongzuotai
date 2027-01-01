# Kejicode Studio 三端功能核对与移植清单

2027-01-01 ｜ 基线 807fed4 ｜ Windows、Android、DSH 共享视图

## 核对范围

- [拍片哥工作台 80eab58](https://github.com/paipiange2/gongzuotai/tree/80eab58f38a11b9208097a49ae1d0af8371fe976) 的 src/client/app 页面、主面板及 desktop 文件清单。融合版原来从 0467143 起步，后经 e7f9b3e 合入 v0.5.6。DSH 原版入口能访问某个页面，只计作原版能力。
- [Prompt Gallery 4a14f73](https://github.com/lukaizj/prompt-gallery/tree/4a14f736a045947e8b3005f6f1863922cec826c7) 公开使用说明、数据组织，对照 PromptGallery.tsx、promptGalleryData.ts、promptGalleryStorage.ts。沿用用户导入授权数据的流程，不重新分发原图和全文。
- 依据 ROADMAP.md、P0 到 P2 交接和现存模块确定上述两个直接对照项目。OpenMontage、Muse、公众号流水线、写作风格作为拍片哥内部集成核对。没有证据表明上游 README 的所有友情链接都在原融合范围。此表按用户功能和流程整理，未逐条运行外部服务。
- 下表的“已有”表示能找到对应的共享端实现。缺口默认同时适用于三个共享界面。原版入口、原生适配和运行验证另计。第一批改动已经计入表内。

## 功能清单

| 编号 | 上游入口或能力 | 共享端已有 | 还需补齐及验收条件 |
|---|---|---|---|
| 01 | HomePage / chrome | 快捷入口、近期项目、示例模板、响应式导航 | 自定义轮播、背景、快捷排序和主题偏好，重启后保持 |
| 02 | ProjectCenter / browserDrafts | 七类项目、阶段、作品关联 | 跨工坊归集最近草稿、恢复上次编辑位置、项目复制与跨端迁移，验证重名和冲突 |
| 03 | StudioPage / MarkdownEditor | 生成、手写、编辑、另存副本、TXT 与 Markdown | 自动恢复未保存草稿、格式工具栏、实时预览、选区改写、引用、版本对比回退 |
| 04 | 标题、营销、小红书 | 通用写作与项目阶段 | 多候选标题、渠道文案、品牌语气、笔记卡片、标签及专用导出 |
| 05 | ContentInspectionPanel | 原版 inspectContent 统计、套话、结构建议 | 将通用检查扩展到各专用编辑器，区分渠道要求和人工审核 |
| 06 | GroupedModelPicker / BackendManager | 账户模型列表、名称分类、全部模型开关 | 分组搜索、能力协商、可用性检测、默认模型与故障说明，核对授权范围 |
| 07 | ImageGenPanel | 三种尺寸、兼容模型质量、文件与素材参考、图片编辑 | 粘贴、拖放、参考图排序裁切、蒙版、风格预设、批量多结果逐张归档 |
| 08 | 视频直出 | 文生视频、Wan 规格、任务恢复和查询 | 按模型适配参考图、首尾帧、参考视频、预估费用及错误恢复。批量分镜需独立保存生成参数 |
| 09 | GraphicStudioPage | 多页编辑、缺图批量回填、HTML / JSON | 套版、跨页联动、逐页高清 PNG 和整组 ZIP，验收字体、长文分页与大文件 |
| 10 | GzhWorkspace / GzhPipelineService | Markdown、封面、批量任务、排版、历史和导出 | 九节点流程、两套写作风格、素材证据、分档质检、逐节点审核和失败续跑 |
| 11 | WechatPublishService | 可导出文章供手工使用 | 公众号授权、素材上传、草稿箱同步、幂等与失败回执。发布必须由用户明确触发 |
| 12 | EcomStudioPage | 商品档案、画布、五类套图与回填 | 商品提取、去背景、细节与海报合成、渠道规格、成套导出和发布前核对 |
| 13 | ComicStudioPage | 角色、分格、插画选择和缺图生成 | 角色一致性、布局与对白精调、整组输出和发布预览 |
| 14 | StorybookPage | 童书分镜、插图、整书 HTML | 主题与年龄细分、跨页人物约束、预览翻页、打印与整书交付 |
| 15 | MuseStudioPage | 通用图像及视频项目阶段 | 独立任务状态、参考素材、生成记录及结果归档。只有已授权服务才做联调 |
| 16 | VideoStudioPage / ProjectEditorPanel | 分镜、时间线、镜头参考、CSV / JSON、视频回填 | 镜头裁切、多轨预览、转场、素材关联和可重开工程 |
| 17 | Animation / Clip / Media / ReferenceAnalysis | 现有分镜描述与通用视频生成 | 动画、片段生产、媒体流水线、参考分析，逐步审片及退回重做 |
| 18 | 各类视频导入 | 共享素材选择 | 漫画、童书、公众号、热点转分镜，GitHub 宣传、录屏演示、口播脚本与提案审核 |
| 19 | LocalAsr / LocalizationDub / PostProduction | 文字对白及制作备注 | 本地转写、字幕校正、配音、本地化、音画同步、后期与混音 |
| 20 | OpenMontage / AdvancedRender / Delivery | 独立端可保存已生成视频 | 引擎安装检测、渲染队列、成本、日志、成片归档与交付清单。手机需受信宿主或兼容服务 |
| 21 | History / Assets / Lightbox | 作品搜索、类别和项目过滤、素材回填 | 批量选择、标签、去重、失效链接、原件保存、跨项目移动和批量下载 |
| 22 | GenerationQueue / Log | 文字、图片、视频任务及恢复、结果回填 | 原队列统一映射、排队顺序、重启恢复、失败分类。验证断线后不重复发起付费请求 |
| 23 | PublishQueue / Analytics | 本地作品与任务基础统计 | 多平台授权、定时发布、回执核对、渠道统计、内容与成本报表 |
| 24 | TemplateManager / Inspiration | 内置模板、提示词库、收藏与最近使用 | 自建模板、变量填充、编辑、打包迁移和灵感关联 |
| 25 | HotSpotPage / ToolWelfarePage | DSH 可切原版 | 共享端热点检索、选题转项目、工具分类收藏、离线缓存及来源时间 |
| 26 | Gallery 搜索与详情 | 分类、模型、来源、同义词、收藏、随机回看、同类推荐、版本编辑、导出、/ 搜索和三类回填 | 核对四维标签与原数据字段、收藏深链接、收藏冲突合并、相似排序 |
| 27 | Gallery 浏览与性能 | 分页、换一批、手动导入、缓存 | 自适应瀑布流、续载、悬停和触屏预览、内容哈希增量更新、断点恢复 |
| 28 | Gallery 视频风格与随机动效 | 随机抽取及记录 | 风格图鉴、关键词、色板复制、聚光灯动效和减少动画选项，素材授权另核 |
| 29 | BackupSettings / desktop 独立版 | 本机存储、DSH Host 修订及冲突恢复 | 全工作区备份、导入预检、旧数据迁移、可回滚恢复、视频文件归档与版本升级 |
| 30 | 账号、同步及设置 | API Key 会话、Windows 和受限 DSH 账户适配 | Android App Link、真实 OAuth 验收、账号隔离、跨设备项目和作品同步、离线冲突、配额与删除传播 |
| 31 | About / UpdateCheck | 构建随附 LICENSE 和第三方声明 | 应用内版本、更新说明、签名校验、兼容迁移和回退 |

## 首批实现与验证

- 共享入口 src/studio/Studio.tsx、CreationTools.tsx、creation.ts、PromptGallery.tsx、studio.css。复用当前分支 src/client/app/contentInspection.ts。写作副本走现有作品库，原稿保留，未另存正文只在当前会话保留。提示词应用只改当前创作输入，不触发付费请求。
- 对照现有网关 backend/internal/service/qwen_video.go 的 parseWanCreate。wan3.0-video 直出支持 2–30 秒、比例、分辨率和音频。gpt-image- 前缀的单次生成及编辑增加可选质量，具体供应商接受情况待联调。未选参数时保留原请求。未修改服务器、计价、支付和权限。
- TypeScript、21 个测试文件共 107 项通过。studio/tests/creation-smoke.cjs 用干净 Electron 运行时、临时数据目录，在 1280×774 和 390×774、减少动画下验证浅色、质检、另存与重载、搜索快捷键及三个入口回填。测试使用共享构建，无真实账户。
- Windows 和 Android 使用同一 Vite 输出，DSH 打包独立入口。插件包检查通过，Android 调试签名 v3 通过。窄屏模拟不能覆盖 Android WebView 的文件选择、原生保存和系统返回行为。DSH 页面交互、账号、真实模型、计费和跨设备同步没有通过本次自动化验收。

## 下一批次

1. 从 02、03、21、29 开始，先覆盖草稿恢复、项目归档、素材批量和备份预检。验证损坏备份、同名项目、容量不足、跨端往返、原数据保留。
2. 按 04–14、24–28 完成渠道编辑器和提示词差距。每项验证离线操作、导出重开、移动端布局、DSH 插件和独立端。
3. 15–20、22、23、30–31 涉及宿主、账户或服务端。先验证服务能力、权限、断线恢复和任务归属，再开放真实调用。三端共用代码与账号下的数据同步分别验收。

# Kejicode Studio P1 专业编辑器交接（2026-12-31）

## 当前基线与目的

在上一轮专业工作台 ac91f84c6eaa32591a4e346ad2d0d6a55bb938fb 基础上继续原版工坊整合，开发分支 studio/multiplatform。不是新增菜单，而是四类可编辑、可保存、可导出的专业本地编辑器。保留前一轮的七工作流、统一项目/作品/任务、Prompt Gallery、原版 DSH 入口和现有模型连接；没有调用真实模型、付费接口、生产站点A/B或外部账号。

## 实现范围与原版来源

| 模块 | 本轮真实功能 | 原版来源/剩余能力 |
|---|---|---|
| 电商 | 30 商品档案（名称、SKU、分类、价格、原价、卖点、规格、照片），自由 Canvas 图层文字/色彩/位置/尺寸/透明度/拖拽/层序，四个原版 Canvas 模板，PNG、档案 JSON 导出 | 直接复用 MIT 原版 src/client/app/ecomStudio/localCompositor；原版其余14个AI辅助工具、商品套图和自动场景生图待Host适配 |
| 多页图文 | 20页，新增/复制/删除/上下排序，四版式，三比例，每页标题/副标题/正文/配色/压缩本地图/裁切位置，实时预览，自包含HTML及JSON备份/导入 | 参考 MIT GraphicStudioPage；尚未迁移自动拆页、逐页批量生图、ZIP图片包；本轮文件是可打开HTML，不是PNG图片ZIP |
| 公众号 | 标题/作者/眉题/正文/文末说明，Markdown工具栏、四主题、字号/行距/对齐、手机/宽屏实时预览、历史版本和恢复、复制排版、HTML/Markdown/JSON、导入草稿 | 复用原版 MIT applyMarkdownAction；不自动加载外图、正文严格转义；尚未迁移热点、自动插图、真实公众号草稿上传和发布 |
| 视频 | 100镜头编辑/复制/移除/排序，景别/运镜/时长/画面/对白/备注，本地参考图，时长和时间轴，6版本快照恢复/删除，CSV/JSON | 参考 MIT StoryEditorPanel / storyEditorModel，Host OpenMontage script/scene_plan/assets 阶段仍未接入渲染；本轮是制片分镜，不是视频渲染 |
| Prompt Gallery | 保留上一轮原有 1145+541 例及本地导入/搜索/收藏/模板变量/历史等；无本轮退化 | lukaizj/prompt-gallery MIT 软件许可，具体数据/图片仍按各自授权，不批量下载或使用第三方图 |
| 漫画、童书、Muse | 保留上一轮真实工作流、记录、显式模型操作 | 本轮未新增漫画分格与角色编辑、童书逐页排版、Muse专属编辑器；下一批 P1b |

全内容区专注工作区，点击任一对应项目→专业编辑器；“创作流程”返回项目列表和原阶段。Workspace 的项目 document 向后兼容、通过原 IndexedDB 串行保存，项目隔离。历史阶段记录不会被编辑器覆盖。Windows/Android 导出均接原生文件选择器；Windows 来源与 MIME、文件名、尺寸和 base64 校验，Android MIME白名单及用户确认文件位置。网页/DSH保留本地Blob。Android补齐CSS代码分块加载；本地图像内存blob加入图像CSP，而脚本/导航其他限制不变。

## 最终 R3 实际验收

- 12:54:48 本轮最后定向 Vitest 10个真实源文件、52/52通过（不重复扫描 .artifacts），全项目 tsc --noEmit 通过；Vite生产构建通过。
- 真实 Windows Electron 启动隔离 profile，用户界面创建电商/多页图文/公众号/视频四项目，使用代码绘制的本地合成商品图片，不使用第三方素材。
- 电商：用真实照片导入、改商品名/价格、选择促销海报，实文件 PNG 1080×1350、175105字节，JSON 20450字节并核对名称。
- 图文：编辑两页、嵌入本地图并调整顺序，导出 HTML 7922字节，检查顺序和内嵌图；JSON 5214字节，检查页序。
- 公众号：修改标题/正文，保存版本，HTML 987字节可打开并检查标题、加粗文本，脚本标记安全转义且未执行；JSON 785字节核对标题。
- 分镜：两个镜头 4+7=11秒、导入参考图、创建版本，CSV 288字节、JSON 41421字节并核对顺序、时长、版本、图片。实际文件通过正常IPC写入，测试仅模拟用户在原生另存为对话框选择隔离路径。
- 关闭并重新启动后，四个项目编辑内容全部恢复；1440×960实桌面、390×844移动视口（非真机）均可操作、无横向溢出；渲染器错误0，网关调用0。真实截图发现并解决旧首页轮播 aside 样式污染、嵌套侧栏挤压等问题；最终8截图已生成。
- 深度回归：实际DSH Electron ABI149运行 **230个原始源码文件**，1693项，1654通过、18失败、21跳过；另1个既有加载失败。7个失败文件，完整19个失败标识与原来 P0 同环境基线逐一比较 old19/current19，新旧差集0，.artifacts 路径0。因此无新测试失败证据，但明确原版全量不全绿；不称100%测试通过。
- Android APK编译且v3签名验证成功；ADB设备列表为空，未实机安装、未实机点击文件导出。DSH编译、7MiB体积门槛（4.90MiB）、9个数据集和插件tar正常；上一轮实际独立profile安装曾受离线元数据/官方npm网络 ECONNRESET阻碍，这轮只验证构建和打包，未修改或安装到正在使用的DSH profile。

## 产物和复现

Windows 绿色版入口：.artifacts/p1-windows-r3/Kejicode Studio.exe。上一版安装包备份 .artifacts/p1-prior-ac91f84，原R2程序目录保留。截图在 .artifacts/p1-preview/01-ecommerce-desktop.png、02-graphic-desktop.png、03-article-desktop.png、04-storyboard-desktop.png、05-storyboard-mobile.png、06-ecommerce-mobile.png、07-graphic-mobile.png、08-article-mobile.png。

| 产物 | 字节 | SHA256 |
|---|---:|---|
| .artifacts/Kejicode-Studio-win-x64.zip | 162678591 | 59445eadb2833d0b1228af213c55aa3c9b59f22cd9f4f97aa30f72d928ce214f |
| .artifacts/Kejicode-Studio-debug.apk | 4199945 | e64831ffaacf4da1db997ca0345ce8002ff3663e2923656ee41958a07ee5abe5 |
| .artifacts/p1-dsh-r3/dsh-paipiange-0.5.5.tgz | 23425156 | 2883c68948cf76d4d710a48934f2e0a911222c124e4201c9025d03a9866a2898 |

复现脚本 studio/tests/windows-p1-smoke.cjs 真实打开打包应用。设置 STUDIO_ELECTRON 指向 R3 exe；STUDIO_PLAYWRIGHT_CORE 指向安装的 playwright-core。测试拒绝任何真实网关调用，每轮独立 profile/文件目录。源码、文档与测试同步开发分支，产物、测试导出、截图、profile 数据不提交Git。

## 接下来

1. P1b：原版漫画角色库/分格和每格图片、对白；童书逐页插画编辑与完整书稿导出；电商套图、图文图片ZIP及跨编辑器素材选择/标签/版本；Prompt Gallery 继续提升本地可导入的筛选、样式、图像展示；逐项实际编辑、保存、重启和导出。
2. P2：把原版 Host 的 SQLite、项目资源管理、GenerationQueue、原版API合同和受控本地worker接进 Windows/DSH；Android可选授权连接桌面 worker，而不是硬塞 Node/SQLite 原生插件。提供权限隔离、备份恢复、重试/暂停/取消和任务持久化；仅合成测试。
3. P3：经用户另行明确授权才接 OpenMontage/FFmpeg/Remotion、ComfyUI、重型合成和真实账号发布；模型调用默认显式、按费用确认。不得把不能验证的原版功能冒充已移植。

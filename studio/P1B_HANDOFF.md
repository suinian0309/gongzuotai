# Studio · 上游 0.5.6 与漫画童书编辑

从开发分支 59eefda 接续，合并 paipiange2/gongzuotai main fdd59c9。原版新增的叠号批量面板在 DSH 的原版 Muse 工坊中，未连接实际账号或执行批量任务。

## 本次使用

- 首页选择手绘漫画或专属童话书，进入专业编辑器。最多 12 个角色、32 页，漫画每页 1–4 格。可调整页序、立绘、每格插画、角色、对白和正文。画面描述与角色文字可以送到图片创作，确认模型后才会提交。不会自动发送本地插画，也不会自动把生成结果写回书稿。
- 书稿和项目记录通过现有本机存储保留。全书 HTML 包含内嵌插画，JSON 为作品数据导出。原生导出受现有 32 MiB 限制。未提供书稿 JSON 重新导入。
- DSH 项目中可直达相应原版工坊。原版项目、后端与 Studio 独立，切换不会同步两边的数据。原版和定制版插件共用 dsh-paipiange 名称，建议隔离 profile。
- 提示词中心选择 Prompt Gallery 导入，选择分类后在线导入。只读取所选公开文字目录，不带网关凭据。也支持本地文件。lukaizj/prompt-gallery 参考提交 0a67980a，图文内容商业使用与再发布须核验，不随仓库和安装包打包。实际读取主分支建筑分类 64 条，精选库 7564 条中 7563 条有可用正文，另 1 条空正文；目录有更新时以实际结果为准。

## 本次验证

- Vite、tsc、tsdown、插件单包检查通过。普通 Node 测试无法加载宿主 SQLite 原生 ABI，改用 DSH Electron 的 Node 模式，src/studio、webServerAdapter、DiehaoBatch 12 文件共 105 项通过。未跑全仓回归。
- Windows 隔离 Electron 运行 studio/tests/windows-p1-smoke.cjs 和 windows-books-smoke.cjs，六编辑器文件导出和重启恢复通过，另测窄屏及向图片创作传递文字。测试设置 STUDIO_ELECTRON 和 STUDIO_PLAYWRIGHT_CORE，本地文件选择使用测试目录。
- DSH 官方 CLI 独立 web profile 挂载解包后的 0.5.6 TGZ，使用本地项目依赖，验证侧栏、图文、漫画编辑器、跳转原版和返回。修正客户端动态拆包和样式加载，增加本地 require 拆包门禁。未覆盖日常 desktop profile，未测试市场安装。
- Android 15 API 35 x86_64 官方模拟器，实际安装调试 APK、冷启动、系统栏避让、创建童书、添加第二页、系统选择器保存 HTML 并核对两个 section。最终重新安装后再次启动，项目列表保留。未接实体手机。
- 本次未使用真实 API Key，未验证付费生成、生产发布、站点授权。后续仅使用约定的隔离环境进行联调。Windows 和 Android 尚未移植完整 DSH Host 服务、本地渲染及发布。

# Web 上游选择与合规记录
私有产品仓库 suinian0309/gongzuotai 并非上游；主底座是该仓库现有 React/Vite。源代码许可不代表示例素材、商标、用户内容或供应商能力授权。所列候选只按核实状态处理。

| 上游 | 许可和固定版本 | 本轮使用方式 |
|---|---|---|
| [拍片哥 Gongzuotai](https://github.com/paipiange2/gongzuotai/tree/80eab58f38a11b9208097a49ae1d0af8371fe976) | 根 MIT，paipiange contributors；已包含于本仓库 | 复用现有工坊、工作流、正文质量检测、编辑/图片工具等；新发现页直接 import 原开源的 ScenicArt / SectionHeading，不重写原工坊。 |
| [VideoFly](https://github.com/zifeixu85/videofly-template/tree/16c26ea13a6ac1be34efebd077759cf973082a23) | MIT，Copyright 2024 saasfly，保留 src/studio/web/vendor/videofly/LICENSE | 实际引入响应式 hook（blob c91e543e1860e0b6c4bcb08557a56f8feaa9c133）与任务存储（原 blob 64137d4eae609d02dac8c3b954419daf30601919），将后者限制为有标识、可清空、限时/限量的本标签页演示任务，绝不另引其积分账本、支付或登录；首页保留自己的品牌与图文。 |
| [Prompt Gallery](https://github.com/lukaizj/prompt-gallery/tree/4a14f73) | 代码 MIT；第三方收录的数据和图不等于可商用 | 原项目开发已实现筛选、用户授权导入和三类回填；当前分发只含自有示例，不宣称批量第三方素材获授权。 |
| [Infinite Canvas](https://github.com/basketikun/infinite-canvas/tree/300f67881bc31e1753bf74a9ca03baf8f275ea12) | 根 MIT，Web目标文件需逐项记录；DSH插件等限制部分不引入 | 实际合入节点尺寸与对齐算法，画布交互使用 React Flow 12.12.1（MIT），逐模块来源与 MIT/ISC/BSD 等依赖全文随 Web 产物分发；不打包 DSH Elastic License 插件或第三方媒体。 |
| [连镜 Kule](https://github.com/zaylora/video-canvas/tree/520d24d64d57a6db04eb6b8f59f508562a9c214c) | 根 MIT，2026 Smooth | ReactFlow/Go画布关系可对照；不引入它的计费与管理服务。目前未整套移植。 |
| [AID Studio](https://github.com/shijue-aid/aid-studio/tree/330b896d612576384898f8d570ffdeb37bb07a8f) | 根 MIT，2026 光子讯息(杭州)科技有限公司 | 研究可复用的前端短剧/镜头模型，不部署其 Java 后端，不采用第三方素材库。暂不声称代码已合并。 |
| [BeatDesign](https://github.com/BeatAPI/BeatDesign/tree/42a71229601111df45b0f74d5fbe9626a37115d9) | 根 Apache-2.0；做移植时带许可证、修改说明及适用 NOTICE | 直接复用其浏览器视频取帧器 src/core/media/video-frame.ts (原 blob babddadcebd737869155e82ba2b89c83cb0c5e79)，适配为只读本机、4–60 秒、限像素/尺寸及时限。原仓根仅 LICENSE 无 NOTICE；随附 Apache-2.0 全文与文件修改说明。未引入第三方模型服务、下载器或音乐资产。 |
| 数悠 AI | 需核实用户所指的准确仓库以及逐组件授权 | Vue框架不整站移植；不冒称已复用。 |
| Open-Higgsfield | 当前未确认有明确可商用代码许可证 | 不取源码或资产。商业参考站 YWave 仅作公开使用体验参照。 |

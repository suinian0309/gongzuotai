# Web 上游选择与合规记录
私有产品仓库 suinian0309/gongzuotai 并非上游；主底座是该仓库现有 React/Vite。源代码许可不代表示例素材、商标、用户内容或供应商能力授权。所列候选只按核实状态处理。

| 上游 | 许可和固定版本 | 本轮使用方式 |
|---|---|---|
| [拍片哥 Gongzuotai](https://github.com/paipiange2/gongzuotai/tree/80eab58f38a11b9208097a49ae1d0af8371fe976) | 根 MIT，paipiange contributors；已包含于本仓库 | 复用现有工坊、工作流、正文质量检测、编辑/图片工具等；新发现页直接 import 原开源的 ScenicArt / SectionHeading，不重写原工坊。 |
| [VideoFly](https://github.com/zifeixu85/videofly-template/tree/16c26ea13a6ac1be34efebd077759cf973082a23) | MIT，Copyright 2024 saasfly，保留 src/studio/web/vendor/videofly/LICENSE | 实际引入响应式 hook（blob c91e543e1860e0b6c4bcb08557a56f8feaa9c133）与任务存储（原 blob 64137d4eae609d02dac8c3b954419daf30601919），将后者限制为有标识、可清空、限时/限量的本标签页演示任务，绝不另引其积分账本、支付或登录；首页保留自己的品牌与图文。 |
| [Prompt Gallery](https://github.com/lukaizj/prompt-gallery/tree/4a14f73) | 代码 MIT；第三方收录的数据和图不等于可商用 | 原项目开发已实现筛选、用户授权导入和三类回填；当前分发只含自有示例，不宣称批量第三方素材获授权。 |
| [Infinite Canvas](https://github.com/basketikun/infinite-canvas/tree/300f67881bc31e1753bf74a9ca03baf8f275ea12) | 根 MIT，Web目标文件需逐项记录；DSH插件等限制部分不引入 | 实际合入节点尺寸与对齐算法，画布交互使用 React Flow 12.12.1（MIT），逐模块来源与 MIT/ISC/BSD 等依赖全文随 Web 产物分发；不打包 DSH Elastic License 插件或第三方媒体。 |
| [连镜 Kule](https://github.com/zaylora/video-canvas/tree/520d24d64d57a6db04eb6b8f59f508562a9c214c) | 根 MIT，2026 Smooth | ReactFlow/Go画布关系可对照；不引入它的计费与管理服务。目前未整套移植。 |
| [AID Studio](https://github.com/shijue-aid/aid-studio/tree/330b896d612576384898f8d570ffdeb37bb07a8f) | 根 MIT，2026 光子讯息(杭州)科技有限公司 | 已直接引入 frontend/web/utils/nineGridCameraAngles.ts 的九宫格机位常量与参数，经用户逐镜选择写入导演项目。保留上游 MIT 全文，来源详见 studio/WEB_DIRECTOR_SOURCE.md；不部署 Java 后端，不移植第三方素材库。 |
| [BeatDesign](https://github.com/BeatAPI/BeatDesign/tree/42a71229601111df45b0f74d5fbe9626a37115d9) | 根 Apache-2.0；做移植时带许可证、修改说明及适用 NOTICE | 直接复用其浏览器视频取帧器 src/core/media/video-frame.ts (原 blob babddadcebd737869155e82ba2b89c83cb0c5e79)，适配为只读本机、4–60 秒、限像素/尺寸及时限。原仓根仅 LICENSE 无 NOTICE；随附 Apache-2.0 全文与文件修改说明。未引入第三方模型服务、下载器或音乐资产。 |
| [数游 ShuYou AI Web](https://github.com/shuyou-ai/shuyou-ai-web/tree/b653e0a85b3fc6d9524cbc8158bb6de7f47dd585) | 旧称「数悠」的同音候选；本项目根 MIT / Copyright 2026 ShuYou AI（许可 blob 438962a06812ddaa32e5e9cb8934e07ac9849d04） | 已核实模型目录、分辨率与时长工具；不搬 Vue 页面或商业账户/积分，不当成许可覆盖外部内容。具体可用工具仅按已合入代码记录。 |
| Open-Higgsfield | 当前未确认有明确可商用代码许可证 | 不取源码或资产。商业参考站 YWave 仅作公开使用体验参照。 |

# Web 导演 / 短剧片场 · 实际源码与验收

2027-01-02，基线 `3bc46ad`。实现 `src/studio/web/WebDirectorDesk.tsx`，Props: `{onCreateProject:(p:StudioProject)=>boolean,onOpenWorkshop:()=>void}`。

## 复用与授权

经 GitHub 固定 revision 读取并核对：

| 文件 | 固定来源 | 复制及使用 |
|---|---|---|
| [LICENSE](https://github.com/shijue-aid/aid-studio/blob/330b896d612576384898f8d570ffdeb37bb07a8f/LICENSE) | shijue-aid/aid-studio `330b896d612576384898f8d570ffdeb37bb07a8f` | MIT，Copyright (c) 2026 光子讯息(杭州)科技有限公司 |
| [nineGridCameraAngles.ts](https://github.com/shijue-aid/aid-studio/blob/330b896d612576384898f8d570ffdeb37bb07a8f/frontend/web/utils/nineGridCameraAngles.ts) | 同 revision | 原始纯机位参数文件（无依赖）复制到 `src/studio/web/aidNineGridCameraAngles.ts`，添加逐文件完整 MIT 及原路径头；页面真实使用九个机位选项和标签，将确认机位写入本机镜头制作备注。非3D相机模拟。 |

其他已核对的原版 script/business/storyboard 属于外部 API 读写与线上状态流程，不可直接用作本机无网导演，并未复制。未复制 AID 图片、媒体、用户账号、后端、付费模型、第三方提示词数据；除以上明确许可代码外，分类提纲及本机开发均为 Studio 自建。分发时须保留该复制文件的完整 MIT 版权说明（合法注释 `/*!` 头）；打包前核对最终 Web 产物是否包含版权/许可或配套 NOTICE。已有 MIT 拍片哥创作简报与 Studio `projectFromBrief`、`scriptCues/applyCues`、`ProjectWorkspace`、分镜编辑和本地静音 Animatic 原样复用。

## 功能与边界

六类：产品、电商、品牌、同城、剧情、萌宠；分类具有不同的制作追问、真实信息约束、叙事顺序、建议景别与运镜。用户补齐标题、受众、目标、角色/主体、场景、类型专属信息、素材来源/使用权，才能生成本机可改的规则提纲。也可直接粘贴自己的剧本。不是模型输出，无自动填充虚构规格/报价。正文超 16,000 字、100 段或单镜超限拒绝，不截断原稿；完全重复段落必须明确保留或去重，原剧本仍保留。逐镜预览编辑名称、秒数、景别、运镜、AID 机位、画面及对白；一次明确确认后创建一个普通本机视频项目，项目含原始剧本、镜头结构、角色场景和授权简报，现有专业工坊继续编辑或制作静音分镜样片。模型生成、配音、定价、媒体创建或真实支付必须进入创作台独立核对及确认，导演页不自动执行。

默认不保存未提交表单；显式手动保留、恢复、清理此浏览器草稿。设备同一浏览器用户可能看到，非站点账号隔离或云同步。仅存有界表单字段，不存账户、密钥、会话或素材私有地址。本机接受成功后清除与已提交表单完全相同的手动恢复副本；存储失败或父工作区未确认则保留预览。

## 本机真实 Web 验收

- `vitest run src/studio/web/directorModel.test.ts` 五项逻辑测试：六类模板、字段限制/长剧本、明确重复处理及原剧本保全、相机参数与项目状态、手动表单字段白名单。
- `node studio/tests/web-director-journey-smoke.cjs`：在一次性 Edge 浏览器、loopback 静态服务中通过真实 `WebDirectorDesk` 和真实 `ProjectWorkspace`/StoryboardEditor 的 Props 路由夹具运行完整流程。1280 / 390px：选择剧情分类，补问，本机模板，长文拦截，重复去重，明确本机保留和恢复，预览改镜头与第九机位，一次创建普通项目、进入实际专业工坊编辑、播放生成并浏览器实际保存静音 WebM。ffprobe 验证 960×540 / 540×960，两者约3秒、单视频轨、无音轨。真实模型/外网页面请求均为0，宽窄导演页无横向溢出。合成测试截图/样片位于忽略目录 `.artifacts/director-web/`。
- 该测试使用独立 Props 路由夹具，而不是尚待父分支集成的 Web 主导航。不宣称真实供应商、TTS、B/A 登录、线上部署、商业发布或其他端验收。

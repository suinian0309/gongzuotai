# Web-only 模型目录、视频规格与客户售价快照

本切片接续 [同源账户 BFF](WEB_ACCOUNT_BFF.md)。依据候选 Sub2API：docs/studio-api-contract.md、docs/studio-media-read-contract.md、docs/studio-media-quote-contract.md、docs/studio-media-tasks-contract.md。**候选 Web 客户端仍未正式登记，没有访问或部署 A/B；此处默认不可读取真实站点。**

## 浏览器路径

全部固定同源 GET，credentials=same-origin、no-store、redirect:error；允许的 query 只有组/实际模型/合法时长和分辨率，无账户、地区、站点、租户、Key、金额或供应商选择。无 Cookie 值读取，无客户端认证材料、定价缓存与自动重试。

| 读取 | 路径 | 明确参数 |
|---|---|---|
| 目录 | /studio/api/session/catalog/groups | 无 |
| 模型 | /studio/api/session/catalog/models | groupId |
| 视频规格 | /studio/api/session/catalog/spec | groupId, modelId |
| 只读售价快照 | /studio/api/session/catalog/quote | groupId, modelId, seconds, resolution |

`src/studio/web/webCatalogClient.ts` 导出 loadWebCatalogGroups、loadWebCatalogModels(groupId,signal?)、loadWebMediaSpec(groupId,modelId,signal?)、loadWebMediaQuote({groupId,modelId,seconds,resolution},signal?)，成功返回 `{status:'ready', data, environment, observedAt}`。失败区别 unavailable(未登记/501或路径不存在)、signed-out、expired、forbidden、invalid-request、not-determined(409不确定价/规格)、rate-limited(429)、offline、network-error、service-error、invalid-response、aborted，全部无 data。请求或会话发生变化应主动取消前次请求，清旧目录/规格/价并拒绝迟到结果。只有用户明确点击查询售价时调用 quote。退出/401/过期后清空相应授权数据。

data 形状：

- groups：groups[{groupId,name,isDefault,protocol,billingMode}], mediaRead, mediaQuote, mediaInvoke:false, submissionAuthorized:false。
- models：groupId, models:string[]（原网关 ID），mediaInvoke:false, submissionAuthorized:false。最多 500 个实际 ID，超过则明确失败，不静默删记录。目录不给模型真实媒体类型、厂商、性能或 12 小时成功率，未知即未知。不要用模型名称猜能力。
- spec：groupId, modelId, mediaType:'video', minSeconds, maxSeconds, stepSeconds, resolution, explicitResolutionRequired, pricingUnit:'per_clip', quoteAvailable:false, submissionAuthorized:false, mediaInvoke:false。此处 quoteAvailable:false 表示 spec 资源本身没有报价；只有已授权目录 mediaQuote:true 且此组/模型规格检查通过才允许用户尝试独立报价，不代表一定有确定售价。
- quote：groupId, modelId, seconds, resolution, pricingUnit:'per_clip', amount（**精确八位非零十进制字符串**）, currency:'USD', quotedAt, snapshotOnly:true, requiresConfirmation:true, submissionAuthorized:false, mediaInvoke:false。

客户价格为原服务器只读销售快照，不是锁价、实付、预扣、采购价、报价凭证或创建许可。不能转换成浮点金额再展示，不乘以时长，也不可从另一个组复用。主键必须是 groupId + modelId，不是全局 modelId。查询新规格或切换会话后展示旧金额是不安全的。服务端额外拒绝超过两分钟或超前一分钟的时间戳，这是本 BFF 的保守快照展示新鲜性约束，而不是上游报价有效期或锁价。

## 实际入口：模型广场 → 创作台

选择「读取我的授权分组」后才能看到本会话的组和模型；打开页面、填写提示词、收藏和比较不会出网。未核实类型不按名称推断。选模型「查看参数」可带入同一创作台，然后显式读取其视频规格；输入秒数需满足返回的范围和步长。按「查询此规格售价」才读取独立快照，直接展示八位原币小数字符串，不乘时长。当前提交按钮不开放，展示快照不会创建任务。用户的提示词、附件和素材引用不含在目录或报价请求里。

切换组/模型/时长、切换成演示、隐藏标签页、会话失效、超时均清除相应私有显示；旧请求迟到不恢复金额。授权目录、售价和该目录的收藏不写入浏览器存储。真实站点目录和本机流程演示明确切换。

构建后执行 `node studio/tests/web-product-journey.cjs --catalog`：从完整正式前端包的两个宽度（1280 / 390，减少动画）进入模型广场，以本机 BFF 合成会话核对分组、未知媒体类型、模型带入、长范围秒数、两组同名模型的不同按条售价、丢弃迟到结果、会话拒绝清空以及禁用生成。此测试不连接 B 或生产，不支付或调用供应商。

## 既有 Web 会话与服务注册

复用原账户 BFF 的可信 session resolver / isSessionCurrent 和 region+tenant+issuer+clientId+subject+group+scope+generation 绑定。只有经过部署批准的 Web client/site 注册可在 sites 项上显式添加：

    webCatalog: { registered:true, models:true, mediaRead:true, mediaQuote:true }

可只开 models，或 models+mediaRead；mediaQuote 必须同时有前两项。不能把当前专属 desktop 的 gongzuotai ID 当成 Web app 登记，候选实际 Web OAuth 与 HTTPS 回调仍待批准及验证。默认未配置时 501。用户会话必须实际具有 models:read；规格另需 media:read；报价再需 media:quote。不会请求 inference:invoke、media:invoke、media:tasks:read；即使现有会话另有调用 scope，此入口仍然静态媒体不可调用。

可信服务器适配器新增 readCatalog(binding,query,{signal})，返回 {binding,query,status,response}；both echo 必须精确一致。query 分别为 {kind:'groups'}、{kind:'models',groupId}、{kind:'spec',groupId,modelId}、{kind:'quote',groupId,modelId,seconds,resolution}。只有既有授权会话服务能获取本站只读资源。对应候选 GET：

- /api/v1/app-oauth/groups：无需组选择头，返回当前授权目录。
- /v1/models：按已核验 groupId 使用站点契约中的 X-KejiCode-Group。
- /api/v1/app-oauth/media-specs?model=...：已核验原组实际模型。
- /api/v1/app-oauth/media-quote?model=...&seconds=...&resolution=...：已核验原组、模型、时长与分辨率。

适配器只从仍有效的已登记 Web 会话内部取授权并传到已批准的同一 issuer，绝不读取浏览器传来的身份/Key；不可把授权转到服务返回的其他 URL。BFF 本身不含任何外部 HTTP 客户端。adapter 内的 status 必须映射本站只读资源 HTTP 状态：400无效、401授权失效、403权限不足、409不确定规格/价、429限流、404/501未部署；其他错误通用服务失败，不透传内部响应。

每个选组请求先按会话授权组校验，再重新读取当前真实授权目录和相应组模型；规格与售价资源须返回完全相符的组/模型，报价之前重新读取同组规格并严格验证秒数范围和步长。每次 provider 读取前和响应前均核对会话生命周期。拒绝错绑定/错组/错模型/不确定规格价格、异常精度及违反静态禁止调用的标志；不会换组、尝试普通 Key、POST、生成、查询供应商或扣费。

## Web 任务中心：已有视频原操作的账务回执

专门的 Web 登记可在 `webCatalog` 增加 `mediaTasks:true`；同时要求 `models:read media:read media:tasks:read` 以及上游目录明示 `media_tasks:true` 和固定的 `/api/v1/app-oauth/media-task`。**不是 media:invoke，不需要 media:quote，不能分配新 Key。** 具体受限产品和静态创建门控见 Sub2API 候选 `1617393:docs/studio-media-tasks-contract.md`；该候选实际文档限定已登记桌面，Web 正式注册仍未验收。

在「任务中心 → 已有视频任务」显式读取原授权组，输入已有操作的规范小写 UUIDv4 并手动查询。Web BFF 的 `GET /studio/api/session/tasks/receipt?groupId=…&operationId=…` 重查当前会话、原组目录和已有授权，通过仅限同一绑定的 `readCatalog(binding,{kind:'task',groupId,operationId},{signal})` 读取原操作。实际网关适配须只使用受信 issuer、原组和原有 app binding，不传提示词、不访问供应商。服务实例对各稳定账户最多每秒一次、最多一笔进行中；不轮询，不切组重发，不生成操作号。多实例部署需统一限流。

投影严格限定原操作号、网关任务 ID、已核实单一候选规格（15 秒 720p）、八位原币预扣、本站任务状态、本站账务状态以及创建时间。没有供应商任务 ID、输出 URL、正文或真实支付推断。`reserved/sending/review/submitted/capture/refund/settled/refunded` 不互相替代；404 只表示当前原组/绑定未查到，不能说明未收费或许可另开单。失败、换组或会话过期清除旧回执，原操作号不落客户端存储或日志。浏览器完整入口测试（下列测试同组运行）包含合成待核对与另一组未找到的恢复场景。

## 验证（合成数据，非真实售价）

- node --test studio/tests/web-catalog-routes.test.cjs：真实 localhost HTTP 组/租户/会话隔离，不同组同一模型的八位金额，注册/scope/参数保护，过期/撤销、候选错误、未知与限流。
- pnpm exec vitest run src/studio/web/webCatalogClient.test.ts：同源固定 GET、所有响应身份字段严格匹配、禁用创建、无效响应/状态区分、请求取消与上限。
- node studio/tests/web-catalog-client.browser.cjs：实际 Chromium 只读目录、同组模型/规格、两组不同精确售价、错误时长拒绝、退出授权清空，以及禁止 Cookie 读取与 Storage 写入。
- 生产候选真实 B 的 Web OAuth 注册、真实授权组目录、同组真实价格和完整界面仍需后续正式联调；这里未开模型生成。

## 模型广场：本次授权会话内的横向核对

- Web 模型广场仅显示用户明确读取过的组及其模型，不自动读取其他获准组，不接供应商，不触发生成。不同分组的同名接口模型使用 (groupId, modelId) 独立身份，展示真实接口 ID、授权分组名及 ID；未获本站厂商字段时标「本站未提供」，不能将分组名冒充厂商。
- 组目录、单模型规格与最近按规格查询的售价，仅在当前浏览器运行内存保留。可先后读取不同已授权组，分页浏览（24 个/页）、按组 ID、类型、已读规格、明示参考能力、收藏筛选，网格/列表，至多三项比较。切换组或选择模型时不会隐式读取或报价；已读规格显示实际观察时间，显式重新读取规格时移除该模型旧规格及旧比较价。
- 报价比较保留原币、原始八位小数、片长、分辨率及时间，无汇率换算、不把不同规格/单位当成同价比较。比较用历史快照最长 120 秒；选择模型或修改时长立即清空当前创作的活跃报价，历史对比不成为下单许可。组目录五分钟有效，隐藏页面、离线、离开模型/创作空间、重新读组或收到账号拒绝等会清空。私有目录、收藏及金额绝不写入 localStorage/sessionStorage。
- 当前站点媒体规格合同只给视频时长范围、步长、分辨率和按条计价方式，尚未提供真实厂商、画幅、参考图数量、首尾帧或近12小时有效表现样本。客户端已具备显式输入能力字段与过滤显示；缺失显示「未提供」，不会按模型名称猜测，不捏造成功率。正式生成仍禁止；用户可把模型带入已有可编辑草稿，不开单/扣款。

验收：`vitest run src/studio/web/webCatalogBrowse.test.ts src/studio/web/webCreatorModel.test.ts src/studio/web/webCatalogClient.test.ts`（11 项）、严格 TypeScript、完整 `build:studio`。构建后从根目录运行 `STUDIO_BROWSER=/path/to/chromium python studio/tests/web-model-market-journey.py`，使用真实产品入口 + 合成同源只读合同；1280×774、390×774（减少动画）通过：两个同名分组 29 条目录、24 条分页、同模型 ID 的不同组规格/价格、0.12345678 和 9.87654321 USD / 条、筛选收藏列表/网格及可编辑创作、晚回包不采用、拒绝时清空私有信息、零写请求及外网请求。原 `web-product-journey.cjs --catalog` 双宽只读目录和历史任务回执回归通过。未接生产或真实账户，未放开模型执行。

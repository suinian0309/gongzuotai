# Studio 视频任务本地账务回执（Windows 只读）

2027-01-02，客户端基线 `f246e97`，对照站点候选的 `docs/studio-media-tasks-contract.md`、`AppVideoTaskStatus` 和 `VideoTaskStatus`。

- 账号面板新增单独 tasks 授权档：`profile balance:read usage:read models:read media:read media:tasks:read`，不请求 `media:quote`、`media:invoke` 或任何推理权限。旧授权不能在本地被放大，必须退出后重新明确授权。
- 先手动读取已授权组和 `media_tasks=true` 的现有绑定；选择原创建组，手填已有 canonical 小写 UUIDv4 操作号；仅 GET 固定 `/api/v1/app-oauth/media-task?operation_id=...`，携带该组头。不会生成操作号、读取未知组、扫描、轮询、创建新 Key 或订单；一次只读一笔，每秒最多一次手动读取。
- 只显示服务端已返回的原操作号、网关任务 ID、模型/时长/分辨率、`precharged_amount` 精确八位金额、本地账务状态和任务状态、创建时间。不是实时供应商状态。账本金额不是实付、当前报价或独立退款金额；`refund` 与 `refunded` 分开，`capture` 与 `settled` 分开。没有自动重发、创建、内容下载或未知内容字段。输入及结果只在当前页面内存，不写日志、作品库或账号之间的缓存。
- 404 不证明供应商拒绝或没有费用；403/409 原组、权限或既有绑定不可用时，到原站点核对；401 清除会话及当前回执。切组、修改操作号、失败或退出清空旧显示。
- `node --test studio/tests/account-catalog.test.cjs`：真实本机回调服务和模拟本机 HTTP，验证授权范围、组/UUID/速率门槛、既有绑定、响应字段投影、404/409/403/401、无订单创建、旧scope拒绝。使用假账号和金额。
- 使用本机隔离 Electron（`STUDIO_ELECTRON_RUNTIME`）运行 `node studio/tests/task-receipt-ui-smoke.cjs`：渲染真正 AccountPanel 及任务组件，逐步点击授权、组、输入/查询、待核对/已退款原账务标签、清除旧回执、撤权；原目录的 `account-catalog-ui-smoke.cjs` 亦回归通过。

没有访问正式 A/B、真实账户、供应商或任何实际业务数据。真实 B 的既有绑定、已登记 scope、权限撤销、实际订单与用户账单核对仍需获准后独立验收；当前没有 OAuth 创建许可。

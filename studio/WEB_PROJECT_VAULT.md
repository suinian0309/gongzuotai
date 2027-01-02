# Web 账户工程档案

这是 Studio 自己的项目数据服务。它不持有钱包，不从 Sub2API 读取客户余额，不提交模型任务。浏览器原有 IndexedDB 仍然是本机创作区；这里提供的是**用户主动保存和另存恢复的版本**，不是静默上传、双向同步或多人协同。普通预览未配置正式身份，账户工程服务默认 501，不创建数据库。

## 用户操作

在「专业工坊 → 我的账户工程」主动读取目录。保存前选择一个本机项目并预检；界面列出项目名、关联作品数、字节数和账户基准版本。再按确认键才发送这份快照。只采用现有 `.studio.json` 工程语义，作品引用可还原，任务、账号、日志不随包上传。一旦本机改稿或服务端已有更新，旧版本始终不被覆盖；对过期基准返回冲突，用户重新比较再保存。

另一浏览器登录同一个已登记站点后，可以按版本恢复到本机。恢复重新分配项目和作品 ID，保留作品引用和编辑步骤，拒绝容量不足和无效包；不会替换当前工程、恢复服务任务或自动调用模型。退出账户视图不会抹掉用户先前**明确恢复为本机副本**的项目；请在可信设备上恢复。

## 站点接入

- Node 24 具备 `node:sqlite`；用操作系统仅允许服务账户访问的**非静态、非仓库目录**，显式选择绝对数据库路径。指定 `createProjectStore({filename,validateArchive:readProjectArchive})`；验证器应为本项目 `src/studio/ProjectTransfer.ts` 的受信服务器构建产物，不是客户端脚本或来路不明回调。没有默认数据库路径。
- 由 `createWebProjectRoutes({origin,sites,adapter,store})` 处理列出的固定 URL；原站点会话须提供 `resolveSession` 和 `isSessionCurrent`。站点必须独立登记 `webProjects:{registered:true}`；服务端根据真实用户权限实现 `authorizeProjects(binding) → {binding,read,write}`。不能用前端传来的身份，也不能把 profile、models:read 或 desktop 登记当成项目写权限。未配置适配器时保持关闭。
- 主键隔离环境、region、tenant、issuer、Web client 及稳定 subject。会话/代际/分组用于当前读写许可校验，而非另造用户空间。每次读写重新核对会话；目录发放短时账户视图串，仅用于避免界面在切换账户后写错，并非登录凭证。陈旧上下文必须重新拉取。原资料、请求正文、Cookie 及上下文串均不应记入应用日志。
- `GET /studio/api/projects` 仅返回当前账户工程索引、canWrite 和 context。后续固定请求均带 `X-Studio-Context`。 `GET /studio/api/projects/{id}/versions` 返回元数据，`GET /studio/api/projects/{id}/versions/{revision}` 返回所选版本的可移植工程包。未授权或不存在的工程不会披露所有者。
- `PUT /studio/api/projects/{id}` 需同源 Origin、application/json、视图串和 `If-Match: "当前数字版本"`；新增用 0。请求体即预审过的工程包。服务端独立重验、比较最新版本，再在 SQLite 事务里新增不可变记录。精确重放返回原回执，未知结果不自动重发。更新冲突 409，内容问题 422，测试容量界限 507。该服务没有客户删除、清理历史、改价或模型提交入口。
- 示例保护界限：单包 24 MiB，单用户累计所有版本不超过 64 MiB，默认最多 80 项、每项 100 版。这是可配置的开发保护边界，不是商业扩容/到期政策。原图和视频目前作为受限工程包内嵌内容；没有多 GB 对象存储或长期素材 CDN，上生产前必须有私有存储、归档/删除、运维备份和还原实测。
- 服务器文件可包含明文用户创作内容。权限、磁盘及备份加密、保留与删除政策必须落实；不能把 DB、WAL 或备份放在静态资源路径。备份必须使用 SQLite 一致性备份或在所有连接关闭后做离线快照，不能只在运行中复制 DB 文件。

## 可重现验证

`node --test studio/tests/web-project-store.test.cjs` 使用临时数据目录、真正 SQLite 和同源 HTTP。覆盖独立用户/租户、并行修改同版仅一个提交、精确重放、版本容量、可移植包重校验、撤销和会话切换，并从关闭后的数据库备份重新打开、还原两个版本的正文和关联作品。

构建 Studio 后，`node studio/tests/web-product-journey.cjs --projects` 使用两个独立的临时浏览器上下文、合成授权和回环服务。首个上下文从导演创建双镜头工程，经预检确认上传；另一个无本机工程的上下文读取同一用户的版本、恢复为新 ID 并打开视频分镜编辑器。全程未连接 A/B 或任何付费服务；测试不代表实际站点已部署、真实 HTTPS 会话已登记或正式数据备份已验证。


## 专用 Web 画布工程扩展

画布使用独立类型 `canvas`，不借用既有 Muse、视频或其他七类工坊。包仍为 `kejicode.studio.project` v1；专用规范要求 `stages:[]`、`works:[]`、`excludedJobs:0`，文档严格为 `{kind:"canvas",schema:1,graph:<kejicode.canvas v1>}`。画布图须是非空且无循环的纯文字节点，唯一操作为本机汇集/整理要点；模型、素材、外部地址、嵌入数据、明显凭据及未知字段均拒绝。单包限制1 MiB；沿用现有数据库、owner隔离、容量、版本事务及原7类规则，无数据库迁移。专用 Web 画布可明确恢复为独立本机画布版本，原工坊恢复/导入流程拒绝该类型。

- 画布目录、版本读取和保存使用相同项目 URL 及显式 `X-Studio-Project-Family: canvas`。目录回包专用能力标记为 `family:"canvas"`，缺失即客户端停止；普通路径（不带header）只返回非canvas工坊，回包格式保持旧契约。未知family值返回400；不同类型不可读、不可用不同格式覆盖同一ID。
- 该 header **仅作数据族过滤与格式协商，不是鉴权**。两条分支都必须通过配置登记、同源请求、resolveSession、isSessionCurrent、authorizeProjects、既有ownerKey。独立的短时context必须来自该family的已授权目录读取，不能跨family或跨账户/会话使用。上传最终校验及事务比较仍是原逻辑；默认不登记真实服务。
- 用户只在专用画布入口主动读取目录、预检，普通正文必须勾选；确认后才保存确切快照。另存恢复生成新本机节点/连接标识、使用原有本机画布版本库，不自动执行模型或写账户。历史版本/原账户工程均不覆盖。
- `node --test studio/tests/web-canvas-project-store.test.cjs studio/tests/web-project-store.test.cjs` 合成账号实际回环HTTP与SQLite，覆盖旧路径兼容、错family/context拒绝、不同账户与租户拒绝、失去写权限、冲突及不可变版本。构建 Web 后 `STUDIO_BROWSER=/path/to/chromium python3 studio/tests/web-canvas-account-journey.py` 使用临时合成账号、三套浏览器会话与真实项目路由：桌面两次明确保存、独立手机会话恢复和本机运行、另一账户拒绝查询。绝不代表正式站点的OAuth或项目服务已登记、已部署或真实数据已验证。

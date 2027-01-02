# Studio Web 离线预览交付包与线上前置门禁（不是部署）

## 两个入口，两类用途

`studio/web-local.cjs` 是现有开发中转：读取本机 endpoint.json，并保留桌面历史的 /studio/send 路径；它不是生产 Web 服务，也不能把历史中转入口当作获授权的在线媒体提交。不要把它或本离线预览反代给互联网。真实 Web BFF 的登录、账户、目录、工程、素材分别要求明确可信注册及宿主适配器；本项目仍无可直接启用的生产装配，真实媒体、对话供应商和结算未开放。

新工具单独提供**可携带、无凭据、无供应商**的预发布预览。要求已有锁定依赖、Git 清洁候选和 Node 24+。从源码根执行：

- `node studio/web-offline-release.cjs pack ABS_NEW_DIRECTORY`：只构建到明确的新目录，强制保留域名 fixture.invalid/v1（非供应商），不修改现有 studio/endpoint.json，不安装依赖。生成静态资源与许可、精确路由合同、启动脚本及 SHA-256 完整性清单，清单最后写入。失败目录不可当包使用。
- `node studio/web-offline-release.cjs verify ABS_DIRECTORY`：精确文件白名单、SHA-256、长度、数量核对；拒绝附加文件、链接或缺失。清单摘要不是签名。
- 整个新目录可搬到另一台机器。进入包目录，先 `node launch.cjs verify`，再 `node launch.cjs serve`（或 `serve 18762` 指定空闲端口、Windows PowerShell `start-preview.ps1`、Linux `sh start-preview.sh`）。默认自动选择回环空闲端口，输出 URL，自行打开；Ctrl+C 停止，不写用户原数据。不需要 node_modules/npm 安装。不要把日志存入包目录。
- /studio/health 仅报告 local-ready、artifactVerifiedAtStart 和 productionReady=false，不虚称线上服务健康；真正账户、项目、素材、对话/合成媒体缺配置均返回关闭状态。旧 /studio/send 和未知 API 一律 501，无外部 relay；包不含登录适配器、用户库、调用费用、客户端安装包或模型密钥。浏览器入口常驻提示“离线预览包”，HTTP 内容策略限制自动连接至同源（外部文档的明确用户导航不是后台请求）。

实际交付验证：清洁候选执行 `node --test studio/tests/web-offline-release.test.cjs`，会重新构建孤立包、搬到另一目录、两次启动并断开、检查健康、默认关闭/旧中转、许可证，以及文件损坏、缺清单和附加文件时拒绝。测试只用临时目录和保留域名。再对真实已验证包运行 `python studio/tests/web-offline-release.browser.py ABS_DIRECTORY --wrapper`（STUDIO_BROWSER 指向安装的 Edge/Chromium），检查宽窄屏进入首页、创作、账户、工程、素材及默认关闭；零外部请求或写入。Windows/Linux 可复用同一份包。

## 生产部署计划只做结构检查，不会连接 real B

`studio/web-deployment-plan.example.json` 仅 fictional example，域名和引用全部是演示，不代表任何获批准注册。复制为独立不含秘密的计划文件，再运行：

`node studio/web-production-preflight.cjs check ABS_NON_SECRET_PLAN_JSON`

通过只返回 schema-valid-not-ready / productionReady=false，不等于线上已经登记、适配器真实或上线批准。非零为不符合要求。计划必须包括：

- 明确已登记的 HTTPS Web origin、固定 HTTPS issuer、原站回调、客户端及授权端点；环境为 production，权限为已核准只读能力。应用边界必须实际 TLS；当前身份代码检查 socket.encrypted，不能用伪造代理头来代替。媒体调用/支付与两个 synthetic lab 必须关闭。
- 身份 authority、真实 provider grant、site-bound 加密 credential vault 及独立审查、共享受信 server-owned session adapter，账户读取、目录读取、独立项目/素材权限，受控持久存储、区域/租户/用户绑定，明确控制配额/长期保留、删除截止点、备份恢复及回退证据的**不含凭据引用**。不存在可运行的自动生产配置或默认真实 adapter。
- 未来生产宿主若持有真实已审核适配器，可显式调用工具的 checkAdapterContracts(plan, actual) 确认实际提供的 site-bound 已审查非合成加密 vault 以及各对象具有合同所要求的方法（会复用正式路由构造器，仅检查结构，不执行方法、不打开 DB、不联网、不绑定端口、不挂载服务）。方法存在仍不能证明真实授权、原子撤销、隔离、持久化，结果永远 productionReady=false。不能将此工具转为自动部署。实际可注入 HTTPS 路由装配合同另见 WEB_HOST_COMPOSITION.md；默认关闭且必须独立取得真实宿主和适配器。
- 上线前必须通过真实注册站/指定环境、两独立受控账户的登录/退出/权限、只读报价、工程/素材/画布隔离及恢复；生产容量/速率、磁盘保护、备份/删除留存、真实合法模型供应及中转站唯一现金账本后的开关均需单独批准。勿读取或传递用户密钥，勿将声明参考当批准。

## 可逆发布及回退清单（只准备，不操作服务）

1. 锚定当前运行版提交/树/环境/域名/已登记回调及固定依赖。新版本构建在独立目录，审查清单、第三方许可与遵从素材权利；检查宽窄屏、键盘和明确错误状态。预览成功不等于生产就绪。
2. 若以后有批准的实际服务，先在隔离的真实注册环境确认会话与 BFF，再独立备份私有库。使用 WEB_PRIVATE_BACKUPS.md 的快照与删除截止对账：备份必须经来源、完整性和同库/最新删除截止验证；在新目录恢复，核验原件及版本、账户隔离、旧 ID 不复活。正式空间定价/保留期限由站主决定。
3. 应用回滚和数据回滚不同：默认保留用户数据，仅手工切换已核准旧应用目录（需确认兼容）；不覆盖现役 SQLite、会话或现金账本。任何数据切换需另行批准、最新删除对账、确认不会丢失后续写入，并与唯一中转站账本核对。旧离线预览包可保留、验证后另端口启动；停止旧进程前核对 PID/路径，不触碰其他已有服务。
4. 审查实际运行健康、日志不含凭据或正文、自动调用/合成/真实账单区分。A、常驻 B 以及真实付费没有在此工具任何路径中被联系或启用。

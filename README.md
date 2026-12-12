# LLT — 自建 Linear 风格 Issue Tracker

> 自托管、无 SaaS 依赖的 Linear 风格 issue tracker：Next.js 前端 + Hocuspocus/Yjs 实时协同，配套 LLT MCP 工具链把 issue 读写接进 Agent。

## 项目定位

这不是某个托管协作 SaaS 的官方示例：协作层是自建 Hocuspocus 服务（WebSocket），数据落在自管 SQLite，正文与评论用 Yjs CRDT，附件落本地磁盘。

与托管版相比，这里没有 SaaS 账号、没有 webhook、没有 AI Gateway。身份就是浏览器本地昵称（`src/collab/identity.ts:5` 的 `STORAGE_KEY = "llt:identity"`），不做账号体系——能打开页面的人就能编辑，权限边界应该由反向代理或内网来划。

面向 Agent 的那一侧是 `/api/mcp/*`：一组 Bearer 鉴权的 HTTP 桥接接口，供 MCP 服务端 `llt-issue-tracker-mcp`（工具前缀 `mcp__llt__*`）调用。

MCP 服务端暴露 9 个工具（`llt-issue-tracker-mcp/src/server.ts`）：

- `list_statuses` — 状态枚举、优先级、标签与各状态的消费者
- `list_issues` — 列表，支持 `progress` / `priority` / `assignedTo` / `label` / `search` / `limit`
- `create_issue`、`get_issue`、`update_issue`、`delete_issue`
- `list_comments`、`add_comment`
- `add_attachment`

其中 `list_statuses` 在 MCP 服务端本地实现，**不经过本仓库的 HTTP 接口**——本仓库不提供状态枚举端点，状态与标签的取值以 `src/config.tsx` 为准。

## 功能一览

| 能力 | 说明 | 实现位置 |
|---|---|---|
| Issue 列表 / 新建 | 侧边栏按状态分组，标题就地编辑 | `src/app/page.tsx`、`src/components/IssuesList.tsx` |
| 正文协同编辑 | Lexical + Yjs，光标与段落级同步 | `src/app/issue/[id]/page.tsx`、`src/collab/room.tsx` |
| 属性 | progress / priority / assignedTo / labels / links | `src/config.tsx` |
| 评论 | 支持回复（`parentId`）与 Markdown 渲染 | `src/components/Comments.tsx`、`src/components/MarkdownView.tsx` |
| 附件 | 浏览器上传 25 MB、MCP 文本附件 2 MB | `src/app/api/upload/route.ts`、`src/app/api/mcp/issues/[issueId]/attachments/route.ts` |
| Inbox | 读索引房间的最后评论动态，已读状态存 localStorage `llt:inbox:seen` | `src/app/inbox/page.tsx`、`src/components/Inbox.tsx` |
| 索引摘要 | `index` 房间存所有 issue 的摘要，供列表与 Inbox 一次性渲染 | `src/collab/issues.ts`、`src/lib/server/summary-sync.ts` |
| MCP 桥接 | 9 个工具对应的 REST 端点 | `src/app/api/mcp/**` |

## 架构

### 两个进程

```text
浏览器 ──HTTP──> Next.js (dev 默认 :3000 / 生产 :3100) ──WS 客户端──> Hocuspocus (:1234)
                        │                                              │
                        └─ /api/mcp/*  (Bearer MCP_API_TOKEN)          └─ SQLite: collab.sqlite
                        └─ UPLOAD_DIR 下的附件
```

三个端口各管一件事，别混：

- **3000** 是 `next dev` 的默认端口（`package.json` 的 `"dev": "next dev"`），本地开发就用它。
- **3100** 只出现在生产部署（`PORT=3100 npm start` 与 systemd 的 `Environment=PORT=3100`）。页面端口与 WebSocket 端口互不影响：`/api/collab-token` 用请求 Host 的主机名加 `COLLAB_PORT`（缺省 1234）拼出 WS 地址，不读页面端口；协作服务不在同一主机、或反向代理只对外暴露 3100 时，用 `COLLAB_PUBLIC_URL` 指定浏览器可达的 WS 地址。
- **1234** 是 Hocuspocus 协作服务端口（`COLLAB_PORT` 可覆盖），浏览器和 Next.js 服务端都连它。

### 两个 Yjs 房间

| 房间名 | 内容 | 来源 |
|---|---|---|
| `index` | 所有 issue 的摘要（标题、progress、priority、assignedTo、labels、评论数、最后评论） | `src/collab/issues.ts:5` `INDEX_ROOM = "index"` |
| `issue:<issueId>` | 单个 issue 的完整文档（标题、正文、属性、标签、链接、评论、附件元数据） | `src/collab/issues.ts:6` `ISSUE_ROOM_PREFIX = "issue:"` |

issue 房间名是 `issue:<issueId>`（冒号分隔），不是 `issue-<issueId>`。

### 数据与鉴权

- 协作服务用 HS256 JWT 鉴权。浏览器通过 `POST /api/collab-token` 换取 token（12h 有效）；服务端脚本通过 `mintToken` 自签 5m token 直连房间（`src/lib/server/collab.ts:17-24`，`withCollabDoc` 是它的上层封装，用完即关连接）。
- 两端必须共享同一个 `COLLAB_JWT_SECRET`。协作服务未设置该变量时**直接退出**（`deploy/collab/server.mjs:12-15`）；Next.js 侧缺失时 token 接口返回 500（`src/app/api/collab-token/route.ts:30-36`）。
- 浏览器拿到的 WebSocket 地址按**页面 Host** 推导（`src/app/api/collab-token/route.ts:11-27`）：协议跟着 `x-forwarded-proto`，端口取 `COLLAB_PORT`（缺省 1234）。所以换域名、换入口、加隧道都不用改代码；如果反向代理只转发 3100、WS 在别处，用 `COLLAB_PUBLIC_URL` 显式覆盖。
- 持久化用 `@hocuspocus/extension-sqlite`，**房间名即表主键**。

## 本地启动

### 前置条件

- Node ≥ 20（`package.json` 的 `@types/node` 为 `20.3.3`；生产实测 Node `v22.22.0`）
- npm
- SQLite 无需单独安装，`@hocuspocus/extension-sqlite` 自带

### 安装与配置

```bash
npm install
cp .env.example .env.local
# 编辑 .env.local：至少填 COLLAB_JWT_SECRET 与 COLLAB_URL
```

`.env.example` 里 `COLLAB_JWT_SECRET` 的值是占位文案，换成自己生成的长随机串；这个值必须和协作服务进程用的完全一致。

### 运行

两个进程，**必须先起协作服务**，否则前端打开任何 issue 都会卡在同步中：

```bash
# 终端 1：协作服务（1234）
COLLAB_PORT=1234 \
COLLAB_DB="$PWD/data/collab.sqlite" \
COLLAB_JWT_SECRET='<与 .env.local 一致的长随机串>' \
node deploy/collab/server.mjs

# 终端 2：前端
npm run dev            # http://localhost:3000
# 换端口跑：PORT=3100 npm run dev（页面端口与 WS 端口无关，见下）
```

`npm run dev` 的默认端口是 **3000**；**3100** 只出现在生产部署。WS 地址由请求 Host 的主机名加 `COLLAB_PORT`（缺省 1234）推导，与页面端口无关；协作服务不在同一主机、或被反向代理只暴露 3100 时，用 `COLLAB_PUBLIC_URL` 指定浏览器可达的 WS 地址。

## 环境变量

| 变量 | 必填 | 默认 | 读取位置 | 说明 |
|---|---|---|---|---|
| `COLLAB_JWT_SECRET` | 是 | — | `src/lib/server/collab.ts:12`、`src/app/api/collab-token/route.ts:30`、`deploy/collab/server.mjs:10` | 两端共享；缺失时协作服务退出、token 接口 500 |
| `COLLAB_URL` | 是（服务端） | `ws://127.0.0.1:1234` | `src/lib/server/collab.ts:9` | 服务端脚本直连协作服务用 |
| `NEXT_PUBLIC_COLLAB_URL` | 否 | `ws://localhost:1234` | `src/collab/room.tsx:42-43` | 浏览器直连地址的兜底 |
| `COLLAB_PUBLIC_URL` | 否 | — | `src/app/api/collab-token/route.ts:12` | 反代只转发 3100 时显式覆盖 WS 地址 |
| `COLLAB_PORT` | 否 | `1234` | `deploy/collab/server.mjs:7`、`src/app/api/collab-token/route.ts:22` | 协作服务端口 + 浏览器推导端口 |
| `COLLAB_DB` | 否 | `%h/apps/llt-collab/data/collab.sqlite` | `deploy/collab/server.mjs:8-9` | 源码缺省值是作者机器上的绝对路径（`/home/<author>/...`），**部署必须显式设置**；本仓库文档一律用 `%h` 示意家目录 |
| `UPLOAD_DIR` | 否 | `<cwd>/data/uploads` | `src/app/api/upload/route.ts:7-8` | 附件落盘根目录 |
| `MCP_API_TOKEN` | 否（不设则 MCP 关闭） | — | `src/lib/server/mcp-auth.ts:9` | `/api/mcp/*` 的 Bearer token；需与 MCP 服务端的 `LLT_API_TOKEN` 一致 |

## 状态机（13 态）

顺序与取值来自 `src/config.tsx:12-26` 的 `ISSUE_PROGRESS_IDS`。

| 状态 | 含义 | 消费任务 | 出口 |
|---|---|---|---|
| `none` | 草稿，尚未分析 | 设计 | `design-draft` |
| `todo` | 人工挂起，无自动消费者 | — | 人工改状态 |
| `design-draft` | 设计稿已产出，待设计评审 | 设计评审 | `designed` / `design-review-failed` |
| `design-review-failed` | 设计被打回 | 设计 | `design-draft` |
| `designed` | 设计通过，待开发 | 开发 | `progress` |
| `progress` | 开发中（含评审/测试/部署失败后的返工） | 开发 | `coded` |
| `coded` | 代码已产出，待代码评审 | 代码评审 | `reviewed` / `progress` |
| `code-review-failed` | 历史兼容态 | — | 不再产生 |
| `reviewed` | 代码评审通过，待测试 | 测试 | `tested` / `test-failed` |
| `test-failed` | 测试失败 | 开发 | `reviewed` |
| `tested` | 测试通过，待部署 | 部署 | `done` / `deploy-failed` |
| `deploy-failed` | 部署失败 | 开发 | `tested` |
| `done` | 完成 | — | 终态 |

三条注记：

- `code-review-failed` 是历史兼容态，**不再产生**：代码评审失败现在直接回 `progress`。
- 失败统一回开发环节闭环：`test-failed` 由开发任务接手，修完**直接回 `reviewed`**（不经代码评审）；`deploy-failed` 修复后回 `tested`。
- 状态由外部调度任务驱动流转。本仓库只存 `progress` 字段并提供读写接口，服务端**不强制状态转移合法性**——`PATCH` 只校验值属于枚举（`src/app/api/mcp/issues/[issueId]/route.ts:96-98`），所以 `none` 直跳 `done` 也是允许的，语义靠调度方保证。

## 自动任务（6 个定时任务）

驱动上面 13 态的是一组外部定时任务（不在本仓库内，通过 MCP 接口读写 issue）：

| 任务 | 频率 | 处理状态 | 动作 |
|---|---|---|---|
| 设计 | 10 分钟 | `none`、`design-review-failed` | 出稿 / 增量修补，评论 + 附件，→ `design-draft` |
| 设计评审 | 15 分钟 | `design-draft` | 读附件全文 + 复跑验收，无 blocking → `designed` / 有 → `design-review-failed` |
| 开发 | 15 分钟 | `designed`、`progress`、`test-failed`、`deploy-failed` | 切 `feat/<issueId>` 开发并本地提交 → `coded`（`test-failed` → `reviewed`，`deploy-failed` → `tested`） |
| 代码评审 | 20 分钟 | `coded` | 只读评审 → `reviewed` / `progress` |
| 测试 | 20 分钟 | `reviewed` | 只读跑构建/测试 → `tested` / `test-failed` |
| 部署 | 30 分钟 | `tested` | 按 `deploy` 部署 → `done` / `deploy-failed` |

调度约束：**只在 09:00–24:00 Asia/Shanghai 触发**；**每轮最多处理 3 条，同一仓库内串行**（避免两个任务同时改同一分支）。

## MCP REST API

给 `llt-issue-tracker-mcp` 等 MCP 服务调用的 HTTP 接口。所有请求需 `Authorization: Bearer $MCP_API_TOKEN`（未配置时返回 503，不匹配返回 401）。

### 鉴权与错误码

| 情形 | 状态码 |
|---|---|
| 未配置 `MCP_API_TOKEN` | 503（`src/lib/server/mcp-auth.ts:10-15`，接口整体关闭而不是敞开） |
| token 缺失 / 不匹配 | 401 |
| 协作服务不可达 | 502 |
| 旧正文布局拒绝改写 | 409 |
| 附件过大 / 类型不支持 | 413 / 415 |

### 端点

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/mcp/issues` | 列表，支持 `progress` / `priority` / `assignedTo` / `label` / `search` / `limit` |
| POST | `/api/mcp/issues` | 建单 `{title, description?, progress?, priority?, assignedTo?, labels?, links?}` |
| GET | `/api/mcp/issues/{issueId}` | 详情（`description` 从 Lexical 文档读回纯文本） |
| PATCH | `/api/mcp/issues/{issueId}` | 只改传入字段（状态/负责人/标签/链接/正文） |
| DELETE | `/api/mcp/issues/{issueId}` | 删除（软删 `meta.deleted` 并清索引） |
| GET | `/api/mcp/issues/{issueId}/comments` | 评论列表 |
| POST | `/api/mcp/issues/{issueId}/comments` | 发评论 `{body, authorId?, authorName?, parentId?}` |
| POST | `/api/mcp/issues/{issueId}/attachments` | 传文本附件 `{name, content, uploadedBy?}`，`.md/.markdown/.txt/.json/.csv`，≤2 MB |

状态取值见上一节 13 态；`progress` 之外还有 `priority`（`none/urgent/high/medium/low`）与 `labels`（`feature/bug/engineering/design/product`）。

### 校验与限额

- `title` ≤ 500 字符，`description` ≤ 100,000 字符，`comments.body` ≤ 20,000 字符（`src/lib/server/validate.ts:3-5`）。
- `links` 只接受 absolute `http(s)` URL，其余返回 400；`sanitizeLinks` 会去重。
- 附件名 ≤ 240 字符（`MAX_NAME`），`uploadedBy` ≤ 64 字符（`MAX_UPLOADER`），见 `src/app/api/mcp/issues/[issueId]/attachments/route.ts:15-16`。
- `DELETE` 幂等：重复删除返回 200；软删 `meta.deleted` 并从索引移除。
- 建单/评论写入成功后，索引摘要同步失败只记录日志，响应仍是成功（避免调用方重试产生重复数据）。

### 正文（description）存储结构

`description` 与会话内编辑器共享同一个 Yjs 文档：新房间按 Lexical 结构写（root 为 `Y.XmlText`、段落 `Y.XmlText{__type:'paragraph'}`、文字 `Y.Map{__type:'text'}`），旧房间按 `Y.XmlFragment` 写。

写入会**整体替换正文**（`writeDescriptionText` 按段落重建，不是增量插入）；旧布局房间返回 409 且不做迁移；段落被删空、只剩墓碑的房间同样按旧布局拒绝。

可复制的调用示例：

```bash
BASE=http://127.0.0.1:3100
TOKEN=$MCP_API_TOKEN

curl -sS -X POST "$BASE/api/mcp/issues" \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"title":"[LLT] 示例 issue","description":"第一段\n\n第二段","progress":"none","priority":"medium","labels":["feature"],"links":["https://example.com"]}'

curl -sS "$BASE/api/mcp/issues?progress=designed&limit=20" -H "Authorization: Bearer $TOKEN"
curl -sS "$BASE/api/mcp/issues/<issueId>" -H "Authorization: Bearer $TOKEN"
curl -sS -X PATCH "$BASE/api/mcp/issues/<issueId>" \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"progress":"coded"}'
curl -sS -X POST "$BASE/api/mcp/issues/<issueId>/comments" \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"body":"评审通过","authorId":"__AI_AGENT","authorName":"AI"}'
curl -sS -X POST "$BASE/api/mcp/issues/<issueId>/attachments" \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"name":"design.md","content":"# 设计稿"}'
```

## 附件

三个通道，别用错限额：

| 通道 | 入口 | 单文件上限 | 允许扩展名 | 返回 |
|---|---|---|---|---|
| 浏览器上传 | `POST /api/upload`（multipart） | **25 MB**（`src/app/api/upload/route.ts:10`） | `.md .markdown .txt .pdf .doc .docx .xls .xlsx .png .jpg .jpeg .webp .gif .svg .csv .json`（16 种，`upload/route.ts:12-35`） | 元数据 JSON，写入 issue 文档的 `attachments` |
| MCP 附件 | `POST /api/mcp/issues/{issueId}/attachments`（JSON `{name,content}`） | **2 MB**（UTF-8 字节，`attachments/route.ts:14`） | `.md .markdown .txt .json .csv`（5 种，`attachments/route.ts:17-23`） | `201 {attachment, url}`，`uploadedBy` 缺省 `__AI_AGENT` |
| 读取 | `GET /api/files/{issueId}/{storedName}` | — | 按扩展名给 MIME（`src/app/api/files/[...path]/route.ts:10-29`） | 文本/图片/PDF 内联，Office 按 `attachment` 下载 |

三者都把文件写到同一个根目录：

```text
UPLOAD_DIR/<issueId>/<nanoid(12)><ext>
```

### 浏览器上传

前端把 `<input type="file">` 以 multipart 提交；服务端校验大小、扩展名合规，落盘后把元数据写进 issue 文档的 `attachments` 数组。`UPLOAD_DIR` 未设置时缺省 `<cwd>/data/uploads`。

### MCP 附件

Agent 用它把超过 1000 字符的正文挪出 `description`、变成可下载文档。只收文本类（Markdown / 纯文本 / JSON / CSV），内容按 UTF-8 字节计，超过 2 MB 返回 413，扩展名不在白名单返回 415。

### 读取

`GET /api/files/{issueId}/{storedName}` 只接受**两段**路径：分段数不是 2 直接 404；`issueId` 与文件名不匹配 `^[A-Za-z0-9_-]{1,64}\.[A-Za-z0-9]{1,10}$` 返回 400；解析后的真实路径必须落在 `UPLOAD_DIR` 之内，越界同样 400。

`name` 与 `uploadedBy` 会被清洗：`path.basename` 去掉路径成分、去控制字符，再按 240 / 64 字符截断。

## 部署

下面示例把 `$USER` / `$HOST` 换成你的远端账户与主机，`%h` 是 systemd 里的家目录展开；路径里的 `llt-collab` / `llt-web` 只是示例目录名，可自行替换。

### 协作服务（Hocuspocus）

`~/apps/llt-collab/` 放 `server.mjs`、`.env` 与 `data/`。系统级依赖只有 `@hocuspocus/server`、`@hocuspocus/extension-sqlite`、`jose`。

```ini
[Unit]
Description=LLT Hocuspocus collaboration server
After=network.target

[Service]
WorkingDirectory=%h/apps/llt-collab
EnvironmentFile=%h/apps/llt-collab/.env
ExecStart=%h/.nvm/versions/node/v22.22.0/bin/node server.mjs
Restart=always

[Install]
WantedBy=default.target
```

`EnvironmentFile` 里必须有三个键：`COLLAB_PORT`、`COLLAB_DB`、`COLLAB_JWT_SECRET`。**`COLLAB_DB` 必须显式设置**——源码缺省值指向作者机器的家目录，不设就会写到别的路径上去。

健康检查：

```bash
curl http://127.0.0.1:1234/          # Welcome to Hocuspocus!
curl http://127.0.0.1:1234/health    # {"status":"ok","uptime":N}
```

### 前端（Next.js）

`~/apps/llt-web/` 里 `.env.local` 至少含 `COLLAB_URL`、`COLLAB_JWT_SECRET`、`MCP_API_TOKEN`、`UPLOAD_DIR`。

```ini
[Unit]
Description=LLT Next.js frontend
After=network.target llt-collab.service

[Service]
WorkingDirectory=%h/apps/llt-web
EnvironmentFile=%h/apps/llt-web/.env.local
Environment=PORT=3100
ExecStart=%h/.nvm/versions/node/v22.22.0/bin/npm start
Restart=always

[Install]
WantedBy=default.target
```

### 更新流程

```bash
# 本地（当前 checkout 必须是 master）
cd ~/workspace/llt-local && git archive --format=tar.gz -o /tmp/llt-web.tgz HEAD
scp /tmp/llt-web.tgz <user>@<host>:/tmp/
# 远端
ssh <user>@<host> 'cd ~/apps/llt-web && tar xzf /tmp/llt-web.tgz && \
  PATH=~/.nvm/versions/node/v22.22.0/bin:$PATH npm run build && \
  systemctl --user restart llt-web'
```

三点注意：

1. `git archive ... HEAD` 打包的是**当前 HEAD**，不含未提交改动。部署前确认分支是 `master`，否则发上去的可能是半成品。
2. 打包内容不含 `.env.local`、`data/`、`node_modules`、`.next`，所以不会覆盖远端运行时文件与数据库。
3. **依赖有变更时，先 `npm ci` 再 `npm run build`；否则只 `npm run build`。** `npm ci` 会先删掉 `node_modules` 再重装，耗时且需要网络，日常改代码用不上；但它也是唯一能保证 `package-lock.json` 与实际安装一致的方式。

### 反向代理

`/api/` 与页面转发到 3100，WebSocket 单独转发到 1234：

```nginx
location /ws/ {
  proxy_pass http://127.0.0.1:1234/;
  proxy_http_version 1.1;
  proxy_set_header Upgrade $http_upgrade;
  proxy_set_header Connection "upgrade";
}
```

也可以让浏览器直连 `ws://<host>:1234`，不经过代理（本地默认就是这样）。反代只暴露 3100 时，记得设 `COLLAB_PUBLIC_URL` 指向真正可达的 WS 地址。

## 目录结构

```text
src/
├── app/                    # App Router：页面 + API
│   ├── api/mcp/            # 面向 MCP 的 REST 桥接（Bearer 鉴权）
│   ├── api/collab-token/   # 签 12h JWT 给浏览器
│   ├── api/upload/         # 浏览器附件上传（25 MB）
│   ├── api/files/          # 附件读取
│   ├── api/issues/         # 索引同步入口
│   │   ├── summary/        # 单条同步（syncIssueSummary）
│   │   └── reindex/        # 全量回填（syncAllIssueSummaries）
│   ├── issue/[id]/         # issue 详情页
│   └── inbox/              # Inbox
├── collab/                 # Yjs 房间与文档结构（index / issue:<id>）
├── components/             # UI
├── lib/server/             # 服务端：JWT、文档读写、鉴权、校验、摘要同步
└── config.tsx              # 13 态、优先级、标签
deploy/
├── collab/server.mjs       # Hocuspocus 服务
└── README.md               # 部署手记
```

## 开发

```bash
npm run dev      # 开发服务器（3000）
npm run build    # 生产构建
npm run start    # 起生产服务器（配合 PORT=3100）
npx tsc --noEmit # 类型检查
```

仓库没有测试框架，也没有 ESLint 配置（当前 Next 版本已移除 `next lint` 子命令，仓库亦未安装 eslint）：提交前至少跑一次 `npm run build`（它包含类型检查与静态分析），涉及类型改动时再补 `npx tsc --noEmit`。若要启用 lint，需先安装 `eslint` + `eslint-config-next` 并补上配置文件。

## 来源与致谢

本项目派生自 [Liveblocks](https://liveblocks.io) 的官方示例
[`nextjs-linear-like-issue-tracker`](https://github.com/liveblocks/liveblocks/tree/main/examples/nextjs-linear-like-issue-tracker)
（Apache-2.0），首提交为 `chore: import linear-like-issue-tracker baseline`。

相对上游的主要修改：

- 移除 Liveblocks 托管协作、webhook 与 AI Gateway，改为自托管 Hocuspocus + Yjs（SQLite 持久化）；
- 状态机由 5 态扩展为 13 态（设计/评审/开发/测试/部署闭环）；
- 新增 `/api/mcp/*` REST 桥接接口（Bearer token）供 MCP 服务端读写；
- 新增本地附件上传（25 MB）与 MCP 文本附件（2 MB）、Inbox、Markdown 渲染。

图标来自 [Lucide](https://lucide.dev)（ISC），详见 `src/icons/LICENSE.md`。

界面交互与数据模型参考了 Linear，本项目与 Linear 无关联。

## 许可

本仓库 `package.json` 声明 `Apache-2.0`。上游版权归 Liveblocks 及其贡献者，修改部分归本仓库作者。

当前仓库尚未附带 `LICENSE` 文件：`package.json` 虽已声明 `Apache-2.0`，但缺少许可全文，GitHub 侧会显示为未声明许可。补许可全文与派生声明（移除托管协作、改为自托管 Hocuspocus、13 态状态机、MCP 桥接）属于待补事项。

第三方资产：`src/icons/` 下的图标来自 Lucide（ISC），其版权与许可全文见 `src/icons/LICENSE.md`。

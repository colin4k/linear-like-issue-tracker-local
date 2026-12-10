# 本地部署说明

两个进程：Hocuspocus 协作服务（WebSocket，默认 1234）和 Next.js 前端（默认 3100）。
两者共用同一个 `COLLAB_JWT_SECRET`。

## 1. 协作服务（~/apps/llt-collab）

```
~/apps/llt-collab/
├── server.mjs
├── .env            # COLLAB_PORT=1234  COLLAB_DB=...  COLLAB_JWT_SECRET=...
└── data/collab.sqlite
```

- 依赖：`@hocuspocus/server`、`@hocuspocus/extension-sqlite`、`jose`
- 鉴权：客户端用同一个 secret 签 HS256 JWT（12h），`onAuthenticate` 校验 `/issue/<id>` 或 `/`（索引房间）
- 持久化：SQLite 扩展，房间名即表主键
- 健康检查：`curl http://127.0.0.1:1234/` 返回 `Welcome to Hocuspocus!`

systemd 用户服务 `llt-collab.service`：

```ini
[Unit]
Description=LLT Hocuspocus collaboration server
After=network.target

[Service]
WorkingDirectory=/home/colin/apps/llt-collab
EnvironmentFile=/home/colin/apps/llt-collab/.env
ExecStart=/home/colin/.nvm/versions/node/v22.22.0/bin/node server.mjs
Restart=always

[Install]
WantedBy=default.target
```

## 2. 前端（~/apps/llt-web）

```
~/apps/llt-web/
├── .env.local      # COLLAB_URL=ws://<host>:1234  COLLAB_JWT_SECRET=...  UPLOAD_DIR=...
├── data/uploads/   # 附件落盘目录
└── .next/
```

- 构建：`npm ci && npm run build`
- 启动：`PORT=3100 npm start`
- 附件：`POST /api/upload` 落盘并返回元数据，`GET /api/files/<room>/<id>/<name>` 读取（`?download=1` 走附件下载）
- 正文协同：`/api/collab-token` 签发 JWT，浏览器直连协作服务
  - 默认按页面访问的主机名推导：`ws(s)://<请求 Host>:<COLLAB_PORT 或 1234>`，所以用 IP、域名、隧道哪个入口都能连上
  - 如果 WebSocket 走的是另一个地址（例如反代只转发 3100），在 `.env.local` 里设 `COLLAB_PUBLIC_URL=wss://collab.example.com` 显式覆盖

systemd 用户服务 `llt-web.service`：

```ini
[Unit]
Description=LLT Next.js frontend
After=network.target llt-collab.service

[Service]
WorkingDirectory=/home/colin/apps/llt-web
EnvironmentFile=/home/colin/apps/llt-web/.env.local
Environment=PORT=3100
ExecStart=/home/colin/.nvm/versions/node/v22.22.0/bin/npm start
Restart=always

[Install]
WantedBy=default.target
```

## 3. 更新流程

```bash
# 本地
git archive --format=tar.gz -o /tmp/llt-web.tgz HEAD
scp /tmp/llt-web.tgz colin@<host>:/tmp/
# 服务器
ssh colin@<host> 'cd ~/apps/llt-web && tar xzf /tmp/llt-web.tgz && \
  PATH=~/.nvm/versions/node/v22.22.0/bin:$PATH npm ci && npm run build'
systemctl --user restart llt-web
```

`.env.local`、`data/` 在打包外，更新不会覆盖。

## 4. 反向代理

若前面有 lucky/Nginx，需要把 `/api/` 与页面都转发到 3100，并额外转发 WebSocket：

```
location /ws/ { proxy_pass http://127.0.0.1:1234/; proxy_http_version 1.1; proxy_set_header Upgrade $http_upgrade; proxy_set_header Connection "upgrade"; }
```

或者直接让浏览器连 `ws://<host>:1234`（本例即是），无需代理。

## 功能说明

- **Issue**：标题、正文（Lexical + Yjs 协同）、Properties（progress/priority/assignedTo）、Labels、Links、Comments、Attachments
- **索引房间**：房间名 `index`，存所有 issue 的摘要（标题、属性、标签、评论数、最后评论），侧边栏与 Inbox 都读它
- **Inbox**：读索引里的最后评论动态，`lastCommentAuthor` 不是自己就算通知；已读状态存在浏览器 localStorage（`llt:inbox:seen`）
- **附件**：`/api/upload` 落盘到 `UPLOAD_DIR`，元数据写进 issue 文档的 Y.Array；`/api/files/<issueId>/<file>` 读取，图片内联、其它 `?download=1` 下载、markdown 走前端渲染预览

### 摘要同步

评论、标签这类变化不进索引房间，靠两条路汇合：

1. 前端在 issue 页面把依赖项变化 debounce 后 `POST /api/issues/summary {issueId}`，服务端读该 issue 房间再写 index；
2. `/inbox` 加载时 `POST /api/issues/reindex` 做一次全量回填，兜住漏掉的更新。

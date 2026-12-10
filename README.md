<p align="center">
  <a href="https://liveblocks.io#gh-light-mode-only">
    <img src="https://raw.githubusercontent.com/liveblocks/liveblocks/main/.github/assets/header-light.svg" alt="Liveblocks" />
  </a>
  <a href="https://liveblocks.io#gh-dark-mode-only">
    <img src="https://raw.githubusercontent.com/liveblocks/liveblocks/main/.github/assets/header-dark.svg" alt="Liveblocks" />
  </a>
</p>

# Linear-like Issue Tracker

<p>
  <a href="https://liveblocks.io/examples/linear-like-issue-tracker/nextjs-linear-like-issue-tracker/preview">
    <img src="https://img.shields.io/badge/live%20preview-message?style=flat&logo=data:image/svg+xml;base64,PHN2ZyB2aWV3Qm94PSIwIDAgMjQgMjQiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+PHBhdGggZD0iTTE2Ljg0OSA0Ljc1SDBsNC44NDggNS4wNzV2Ny4wMDhsMTItMTIuMDgzWk03LjE1IDE5LjI1SDI0bC00Ljg0OS01LjA3NVY3LjE2N2wtMTIgMTIuMDgzWiIgZmlsbD0iI2ZmZiIvPjwvc3ZnPg==&color=333" alt="Live Preview" /> 
  </a>
  <a href="https://codesandbox.io/s/github/liveblocks/liveblocks/tree/main/examples/nextjs-linear-like-issue-tracker">
    <img src="https://img.shields.io/badge/open%20in%20codesandbox-message?style=flat&logo=codesandbox&color=333&logoColor=fff" alt="Open in CodeSandbox" />
  </a>
  <img src="https://img.shields.io/badge/react-message?style=flat&logo=react&color=0bd&logoColor=fff" alt="React" />
  <img src="https://img.shields.io/badge/next.js-message?style=flat&logo=next.js&color=07f&logoColor=fff" alt="Next.js" />
</p>

This example shows how to build a Linear-inspired collaborative issue tracker
using [Liveblocks](https://liveblocks.io), and [Next.js](https://nextjs.org/).
Users can create issues with a rich-text editor, giving them priorities,
progress state, and labels. Comments can be left on issues and users receive
notifications if they've been mentioned.

You can optionally enable an AI assistant that you can mention it comments and
will stream in replies. The assistant can create new issues, and edit the
current issue, showing AI presence as it works.

<img src="https://raw.githubusercontent.com/liveblocks/liveblocks/main/.github/assets/examples/linear-like-issue-tracker.png" width="536" alt="Issue tracker" />

## Getting started

Run the following command to try this example locally:

```bash
npx create-liveblocks-app@latest --example nextjs-linear-like-issue-tracker --api-key
```

This will download the example and ask permission to open your browser, enabling
you to automatically get your API key from your
[liveblocks.io](https://liveblocks.io) account.

### Setting up webhooks

You need to set up webhooks to use all features in this example.

- Follow our guide on
  [testing webhooks locally](https://liveblocks.io/docs/guides/how-to-test-webhooks-on-localhost),
  making sure to
  [check the “**commentCreated**” and “**storageUpdated**” events](https://liveblocks.io/docs/platform/webhooks#edit-endpoint-events)
  when creating the webhook
- In the webhooks dashboard, point to the `/api/liveblocks-webhook` path
- Copy your **webhook secret key** from the webhooks dashboard
- Add your webhook secret key to `.env.local` as the
  `LIVEBLOCKS_WEBHOOK_SECRET_KEY` environment variable

### Setting up Vercel AI Gateway

You need your own Vercel AI Gateway API key to run the AI agent, which uses
Anthropic models through the gateway.

- Create an account on [Vercel](https://vercel.com)
- Create a new API key from the [AI Gateway](https://vercel.com/docs/ai-gateway)
  section of the Vercel dashboard
- Add your AI Gateway API key to `.env.local` as the `AI_GATEWAY_API_KEY`
  environment variable

### Manual setup

<details><summary>Read more</summary>

<p></p>

Alternatively, you can set up your project manually:

- Install all dependencies with `npm install`
- Create an account on [liveblocks.io](https://liveblocks.io/dashboard)
- Copy your **secret** key from the
  [dashboard](https://liveblocks.io/dashboard/apikeys)
- Create an `.env.local` file and add your **secret** key as the
  `LIVEBLOCKS_SECRET_KEY` environment variable
- Run `npm run dev` and go to [http://localhost:3000](http://localhost:3000)

### Dev server setup

<details><summary>Read more</summary>

<p></p>

You can optionally run this example locally using the
[Liveblocks dev server](https://liveblocks.io/docs/tools/dev-server).

- Install the example as detailed above
- Run `npx liveblocks dev` to start the server
- Add `baseUrl: "http://localhost:1153"` option to `LiveblocksProvider` and
  `new Liveblocks`
- Replace `secret` in `new Liveblocks` with `"sk_localdev"`
- Run `npm run dev` and go to [http://localhost:3000](http://localhost:3000)

</details>

### Deploy on Vercel

<details><summary>Read more</summary>

<p></p>

To both deploy on [Vercel](https://vercel.com), and run the example locally, use
the following command:

```bash
npx create-liveblocks-app@latest --example nextjs-linear-like-issue-tracker --vercel
```

This will download the example and ask permission to open your browser, enabling
you to deploy to Vercel.

</details>

### Develop on CodeSandbox

<details><summary>Read more</summary>

<p></p>

After forking
[this example](https://codesandbox.io/s/github/liveblocks/liveblocks/tree/main/examples/nextjs-linear-like-issue-tracker)
on CodeSandbox, create the `LIVEBLOCKS_SECRET_KEY` environment variable as a
[secret](https://codesandbox.io/docs/secrets).

</details>

---

## MCP REST API（/api/mcp）

给 `llt-issue-tracker-mcp` 等 MCP 服务调用的 HTTP 接口。所有请求需 `Authorization: Bearer $MCP_API_TOKEN`（未配置时返回 503，不匹配返回 401）。

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/mcp/statuses` | 状态枚举、优先级、标签与各状态消费者 |
| GET | `/api/mcp/issues` | 列表，支持 `progress` / `priority` / `assignedTo` / `label` / `search` / `limit` |
| POST | `/api/mcp/issues` | 建单 `{title, description?, progress?, priority?, assignedTo?, labels?, links?}` |
| GET | `/api/mcp/issues/{issueId}` | 详情（`description` 从 Lexical 文档读回纯文本） |
| PATCH | `/api/mcp/issues/{issueId}` | 只改传入字段（状态/负责人/标签/链接/正文） |
| DELETE | `/api/mcp/issues/{issueId}` | 删除（软删 `meta.deleted` 并清索引） |
| GET | `/api/mcp/issues/{issueId}/comments` | 评论列表 |
| POST | `/api/mcp/issues/{issueId}/comments` | 发评论 `{body, userId?, parentId?}` |
| POST | `/api/mcp/issues/{issueId}/attachments` | 传文本附件 `{name, content, uploadedBy?}`，`.md/.markdown/.txt/.json/.csv`，≤2 MB |

状态：`none / todo / design-draft / design-review-failed / designed / coded / code-review-failed / reviewed / test-failed / tested / deploy-failed / done`。

`description` 与会话内编辑器共享同一个 Yjs 文档：新房间按 Lexical 结构写（root 为 `Y.XmlText`、段落 `Y.XmlText{__type:'paragraph'}`、文字 `Y.Map{__type:'text'}`），旧房间按 `Y.XmlFragment` 写。

约定：

- `description` ≤ 20,000 字符；`comments.body` ≤ 20,000 字符；`title` ≤ 200 字符。
- `links` 只接受 absolute `http(s)` URL，其余返回 400。
- 旧布局（`Y.XmlFragment`）房间的 `description` 只读：写入返回 409，不会把旧正文转成新结构；段落被删空、只剩墓碑的房间同样按旧布局拒绝。
- `DELETE` 幂等：重复删除返回 200；软删 `meta.deleted` 并从索引移除。
- 建单/评论写入成功后，索引摘要同步失败只记录日志，响应仍是成功（避免调用方重试产生重复数据）。

### 部署（systemd）

```bash
# 打包源码（不含 node_modules/.next/data/uploads）
tar -czf /tmp/llt-web.tar.gz --exclude=node_modules --exclude=.next --exclude=data --exclude=uploads -C ~/workspace/llt-local .
scp /tmp/llt-web.tar.gz amd:/tmp/
ssh amd 'tar -xzf /tmp/llt-web.tar.gz -C ~/apps/llt-web'
ssh amd 'bash ~/apps/llt-web/deploy.sh'
```

`deploy.sh` 会 `npm install`、`next build`、`systemctl --user restart llt-web`。服务器上的 `.env.local` 保存 `MCP_API_TOKEN`、`COLLAB_URL`、`AUTH_SECRET`、`UPLOAD_DIR`。

### 附件上传目录

`UPLOAD_DIR`（默认 `./uploads`）按 `issueId/nanoid.ext` 存放；生产环境指向 `~/apps/llt-web/uploads`，由 nginx 以 `/uploads` 路径静态提供。

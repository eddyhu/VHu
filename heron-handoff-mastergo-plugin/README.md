# Heron Handoff for MasterGo

这是一个 MasterGo 插件（从 [heron-handoff-figma-plugin](https://github.com/hallee9000/heron-handoff-figma-plugin) 移植），用于把 MasterGo 设计稿上传到 [heron-handoff](../heron-handoff) 网站并直接生成在线查看链接（类似蓝湖）。

## 工作流程

1. 启动网站服务（见下方）。
2. 启动 MasterGo 客户端，进入「插件 -> 开发者模式 -> 创建/添加插件」，选择本目录下的 `manifest.json`。
3. 运行插件，选择需要上传的 Frame，点击「开始生成并上传」。
4. 插件会把设计标注数据与切图上传到网站。完成后会显示项目地址：
   - 可以直接点击「在网站中查看」；
   - 也可以复制链接发给团队；
   - 之后打开网站首页，也能在全部画板画布中看到该项目。
5. 网站首页：`http://localhost:5001/`，所有已上传项目的画板会平铺在一个可拖拽、可缩放的无限画布上，双击画板即可打开详细标注。每个项目的查看地址形如 `http://localhost:5001/p/<projectId>/?frame=<frameId>`。
6. 在详细标注页左侧「全部画板」列表中，可以直接看到所有项目的画板：当前项目的画板点击即切换，其它项目的画板点击后跳转并定位到对应画板。点击左上角 LOGO 返回网站首页。

## 本地启动

### 1. 启动网站（查看器 + 上传接口）

```bash
cd ../heron-handoff
npm install --legacy-peer-deps --registry=https://registry.npmmirror.com
npm run build
npm run serve
```

`npm run serve` 会启动一个 Node 服务（默认端口 `5001`），同时提供：

- 首页无限画布（全部项目画板）：`http://localhost:5001/`
- 项目查看页：`http://localhost:5001/p/<projectId>/`
- 插件上传接口：`http://localhost:5001/api/projects/...`
- 原始 Demo：`http://localhost:5001/viewer/`

项目数据保存在 `heron-handoff/storage/projects/`（可用环境变量 `DATA_DIR` 修改）。

### 2. 构建并加载插件

```bash
cd ../heron-handoff-mastergo-plugin
npm install --legacy-peer-deps --registry=https://registry.npmmirror.com
npm run build
```

插件默认上传到 `http://localhost:5001/`。在插件「设置 -> 上传设置」中可以分别配置：

- **上传地址**：插件发送上传请求的地址；
- **查看链接地址**：上传完成后生成项目分享链接使用的地址。

也可以在构建时通过环境变量指定默认值：

```bash
# 公网 / HTTPS 部署：上传与链接使用同一个地址
HERON_VIEWER_URL=https://handoff.example.com/ npm run build

# 内网 HTTP + SSH 隧道：上传走本机隧道，链接仍指向内网网站
HERON_UPLOAD_URL=http://127.0.0.1:15001/ \
HERON_VIEWER_URL=http://your-server/ \
HERON_LEGACY_SERVER_URLS=http://your-server/ \
npm run build
```

- `HERON_UPLOAD_URL`：上传接口地址（默认使用 `HERON_VIEWER_URL`，都未设置时为 `http://localhost:5001/`）；
- `HERON_VIEWER_URL`：查看链接地址（默认与上传地址相同）；
- `HERON_LEGACY_SERVER_URLS`：逗号分隔的旧上传地址，用于自动把用户本地保存的旧地址迁移到新的默认上传地址。

### 内网 HTTP 访问：使用 SSH 隧道上传

MasterGo 插件界面运行在受限的 WebView 中，直接请求内网 IP 的明文 HTTP 地址（例如 `http://192.168.x.x/`）时，可能被混合内容 / 私有网络策略拦截。`127.0.0.1` 属于安全上下文，可以通过本机 SSH 隧道转发到服务器的上传服务：

```bash
# 1. 启动本机隧道：127.0.0.1:15001 -> 服务器 127.0.0.1:8787（Node 上传服务）
HERON_TUNNEL_HOST=root@your-server npm run tunnel

# 2. 在插件项目中构建：上传走本机隧道，分享链接指向内网网站
HERON_UPLOAD_URL=http://127.0.0.1:15001/ \
HERON_VIEWER_URL=http://your-server/ \
HERON_LEGACY_SERVER_URLS=http://your-server/ \
npm run build
```

`scripts/tunnel.sh` 会带上 `ServerAliveInterval` 与 `ExitOnForwardFailure` 参数，断线后需要重新运行；也可以把它配置成 macOS LaunchAgent / systemd 服务保持常驻。服务器端 Node 服务需监听 `127.0.0.1:8787`（或通过 `HERON_TUNNEL_TARGET` 指定其它地址，例如 `127.0.0.1:80`）。

## 部署到服务器

网站服务是一个普通的 Node 进程，不绑定本地路径，可直接部署到服务器：

```bash
cd heron-handoff
npm run build
HOST=0.0.0.0 PORT=8080 DATA_DIR=/var/lib/heron-handoff npm run serve
```

然后用 HTTPS 域名（如 `https://handoff.example.com/`）构建插件：

```bash
cd heron-handoff-mastergo-plugin
HERON_VIEWER_URL=https://handoff.example.com/ npm run build
```

只设置 `HERON_VIEWER_URL` 时，上传地址和查看链接地址都会使用该地址。也可以让用户在插件设置里分别手动填写上传地址和查看链接地址。如果服务器只能通过内网 HTTP 访问，请参考上文的「内网 HTTP 访问：使用 SSH 隧道上传」。请确保服务器允许跨域（服务已内置 CORS 响应头）并持久化 `DATA_DIR` 目录（例如挂载磁盘或使用反向代理转发）。

## 开发

```bash
npm run dev          # 监听 src 变化重新构建 dist/code.js 和 dist/ui.html
```

- `src/plugin/controller.ts`：插件主线程入口（MasterGo `mg` API）。
- `src/plugin/background.ts`：初始化、选中/页面切换监听。
- `src/utils/walk.ts`：遍历 MasterGo 文档并转换为查看器需要的 `FILE_DATA` 结构。
- `src/utils/text.ts` / `style.ts`：文本、样式数据适配（MasterGo `textStyles`、`TextStyle`、`isVisible` 等与 Figma 的差异在这里处理）。
- `src/utils/export.ts`：导出画板、切图和组件图片。
- `src/utils/upload.ts`：上传项目数据与切图到网站。
- `src/app/`：插件 UI（React）。

## 与 Figma 原版的主要差异

- 全局 API 为 `mg`，使用 `mg.showUI(__html__, ...)`、`mg.ui.onmessage`、`mg.on('selectionchange' | 'currentpagechange')` 等。
- 消息不再使用 `pluginMessage` 包装：UI 直接 `parent.postMessage({type, message}, '*')`，主线程 `mg.ui.onmessage` 直接收到对象。
- 节点可见/锁定使用 `isVisible` / `isLocked`，填充和特效使用 `isVisible`，导出到查看器时统一转换为 `visible`。
- 文本样式通过 `node.textStyles` 分段读取并生成 `style` / `textTable`。
- 组件使用 `ukey`、`variantProperties`（`[{property, value}]`），实例 `mainComponent` 可能为 `null` 时做了兜底。
- 导出设置使用 MasterGo 的 `exportSettings`（`format` / `constraint` / `isSuffix` / `fileName`）并在调用 `exportAsync` 前清理为 MasterGo 接受的字段。
- 不再在本地生成 zip 下载，而是上传到网站并生成在线查看链接。

## 技术及工具

React + Webpack 4 + TypeScript，依赖 `@mastergo/plugin-typings`。

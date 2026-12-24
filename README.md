# VHu

VHu 是一个面向 **MasterGo** 的设计稿交付（Design Handoff）平台：在 MasterGo 中一键上传设计标注与切图，在网页端生成可分享的在线标注页面，类似蓝湖 / Heron Handoff。

项目由两部分组成：

| 目录 | 说明 |
| --- | --- |
| [`heron-handoff`](./heron-handoff) | 网站端（React 查看器 + Node 静态托管与上传 API） |
| [`heron-handoff-mastergo-plugin`](./heron-handoff-mastergo-plugin) | MasterGo 插件（TypeScript + React，导出并上传设计数据） |

## 功能特性

- **MasterGo 一键上传**：插件读取画板、图层、文本样式、切图与组件信息，上传到网站后直接生成在线查看链接。
- **无限画布首页**：所有已上传项目的画板平铺在同一张可拖拽、可缩放的画布上，支持搜索项目 / 页面 / 画板。
- **双击查看标注**：在首页双击任意画板，进入对应项目的详细标注页并自动定位到该画板。
- **跨项目画板切换**：详细标注页左侧按项目分组列出全部画板；当前项目的画板点击即切换，其它项目的画板点击后直接跳转并选中。
- **设计标注查看**：查看尺寸、间距、颜色、字体、文本样式、图层信息和切图资源。
- **可部署**：网站端是一个普通的 Node 进程，静态资源与上传数据分离，可部署在任意服务器并通过 Nginx 反向代理。

## 快速开始

要求：Node.js 18+（推荐 20 / 22）与 npm。

### 1. 启动网站端

```bash
cd heron-handoff
npm install --legacy-peer-deps
npm run build
npm run serve
```

默认会在 `http://localhost:5001/` 启动：

- 首页无限画布：`http://localhost:5001/`
- 项目查看页：`http://localhost:5001/p/<projectId>/`
- 插件上传接口：`http://localhost:5001/api/projects/...`
- 原始 Demo：`http://localhost:5001/viewer/`

上传的项目数据默认保存在 `heron-handoff/storage/projects/`，可通过环境变量 `DATA_DIR` 修改。

### 2. 构建并加载 MasterGo 插件

```bash
cd heron-handoff-mastergo-plugin
npm install --legacy-peer-deps
npm run build
```

1. 打开 MasterGo 客户端，进入「插件 -> 开发者模式 -> 创建/添加插件」。
2. 选择 `heron-handoff-mastergo-plugin/manifest.json`。
3. 运行插件，选择需要上传的 Frame，点击「开始生成并上传」。
4. 完成后会显示在线查看地址，可直接打开、复制或发送给团队。

插件默认上传到 `http://localhost:5001/`。可在插件「设置 -> 上传设置」中分别修改「上传地址」和「查看链接地址」，或在构建时指定：

```bash
# 公网 / HTTPS 部署：上传和查看链接都使用该地址
HERON_VIEWER_URL=https://your-handoff-host/ npm run build

# 内网 HTTP 部署：上传走本机 SSH 隧道，查看链接指向内网网站
HERON_UPLOAD_URL=http://127.0.0.1:15001/ \
HERON_VIEWER_URL=http://your-server/ \
HERON_LEGACY_SERVER_URLS=http://your-server/ \
npm run build
```

MasterGo 插件 WebView 可能拦截对内网明文 HTTP 地址的请求，此时可以在运行 MasterGo 的电脑上启动 SSH 隧道（`HERON_TUNNEL_HOST=root@your-server npm run tunnel`），让插件通过 `127.0.0.1:15001` 上传。更详细的说明见 [`heron-handoff-mastergo-plugin/README.md`](./heron-handoff-mastergo-plugin/README.md)。

## 部署

网站端可以部署到任意支持 Node.js 的服务器：

```bash
cd heron-handoff
npm run build
HOST=0.0.0.0 PORT=8080 DATA_DIR=/var/lib/heron-handoff npm run serve
```

生产环境建议：

- 使用 Nginx（或其它反向代理）监听 80 / 443 端口并代理到 Node 服务；
- 将 `DATA_DIR` 指向独立的数据盘 / 持久化目录，并定期备份；
- 上传请求体较大，反向代理需放宽 `client_max_body_size`（例如 `500m`）；
- 用 HTTPS 域名构建 MasterGo 插件：`HERON_VIEWER_URL=https://handoff.example.com/ npm run build`，或在插件设置中填写该地址；
- 若只能通过内网 HTTP 访问，可使用 SSH 隧道上传（见插件 README 的「内网 HTTP 访问：使用 SSH 隧道上传」）。

## 开源协议与致谢

本项目基于 [Heron Handoff](https://github.com/hallee9000/heron-handoff)（作者 [leadream](https://github.com/leadream)）进行 MasterGo 适配与功能扩展，遵循 [GNU AGPL-3.0](./LICENSE) 协议开源。

- 原 Figma 插件参考：[heron-handoff-figma-plugin](https://github.com/hallee9000/heron-handoff-figma-plugin)
- 本项目与 Heron 官方无关，MasterGo 适配及新增功能由 VHu 维护。

# deepseek-plugins

DeepSeek Harness（DSH）自研插件与配置扩展合集仓库（Monorepo）。

## 已收录插件

| 目录 | 包名 | 类型 | 版本 | 说明 |
| --- | --- | --- | --- | --- |
| [`plugins/dsh-mermaid-fence`](./plugins/dsh-mermaid-fence) | `@local/dsh-mermaid-fence` | Web UI 插件 | `0.4.1` | 将聊天中的 ```` ```mermaid ```` 代码块直接渲染为交互式图表卡片（支持缩放、`⤢` 全屏检视、图表/源码原地切换与浅/深色主题适配） |
| [`plugins/dsh-file-url-link`](./plugins/dsh-file-url-link) | `@local/dsh-file-url-link` | Web UI 插件 | `0.1.2` | 修复聊天消息中 `file://` 本地文件/目录链接无法点击的问题（左键右侧栏预览 / 目录在访达定位、`⌘+左键` 悬浮窗预览、右键原生文件菜单、修正地球图标） |
| [`plugins/dsh-agent-team-default-on`](./plugins/dsh-agent-team-default-on) | `@local/dsh-agent-team-default-on` | 配置覆盖 Bundle | `1.0.1` | 为所有新建根会话默认开启「启用智能体团队协作（Agent Teams）」 |
| [`plugins/dsh-compact-current-model`](./plugins/dsh-compact-current-model) | `@local/dsh-compact-current-model` | Host 插件 | `0.1.1` | 手动与自动压缩跟随会话最新选择的模型，保留内置压缩事务；仅适配 DSH `0.2.2-rc.5` |
| [`plugins/dsh-node-switcher`](./plugins/dsh-node-switcher) | `@local/dsh-node-switcher` | Web UI 插件 | `0.1.0` | 仅在远程 Web/PWA 访问时显示可配置的节点切换胶囊按钮（跳转至反代切换页，支持自定义 Cookie 名、路径与显示标签），本机桌面端自动隐藏 |

## 目录结构与扩展约定

采用**扁平 `plugins/<plugin-name>`** 结构，不按 UI / Host / Config 再拆二级分类目录——这样当某个纯配置或纯前端插件后续演进出后端 RPC 或配置表单时，目录路径保持稳定，不会破坏 DSH Profile 中的 `link:` 软链。

```text
deepseek-plugins/
├── plugins/                        # 所有独立 DSH Bundle，一目录一插件
│   ├── dsh-agent-team-default-on/  # 配置覆盖类 Bundle
│   ├── dsh-file-url-link/          # Web UI 交互增强插件
│   └── dsh-mermaid-fence/          # Web UI 渲染增强插件（含按需懒加载分块）
├── scripts/
│   ├── check.mjs                   # 校验全部插件的清单、多语言字段、图标与 JS 语法
│   └── new-plugin.mjs              # 快速生成新插件骨架（支持 --kind ui | patch）
├── pnpm-workspace.yaml
└── package.json
```

### 每个插件的标准文件约定

- `package.json`：声明 `@local/dsh-<name>`、`dsh.bundle.patch`（以及前端插件的 `dsh.client` 与 `./client` 导出）
- `cordis.patch.yml`：Cordis 配置补丁行
- `index.js` / `client.js`：宿主侧与浏览器侧入口（纯配置覆盖类插件可省略）
- `locale/zh.json`、`locale/en.json`：插件管理页展示的中英文 `meta.title` 与 `meta.description`
- `icon.svg`、`README.md`：36×36 矢量图标与插件说明文档

## 日常开发与校验

```bash
# 校验所有插件的 package.json、多语言元数据与 JS 语法
node scripts/check.mjs

# 新建一个前端 UI 插件骨架
node scripts/new-plugin.mjs dsh-example --kind ui --title "示例插件"

# 新建一个配置覆盖类插件骨架
node scripts/new-plugin.mjs dsh-example-config --kind patch --title "示例默认配置"
```

## 在 DSH 中安装启用

打开 DSH **设置 → 插件 → 添加插件（Add plugin）**，选择本地目录 `plugins/<plugin-name>` 即可（DSH 会以 `link:` 方式挂载到当前 Profile，例如 `~/.dsh/profiles/desktop/package.json`）。修改本地插件代码后，在插件页关闭再重新开启对应插件（或刷新页面 `⌘R`）即可生效。

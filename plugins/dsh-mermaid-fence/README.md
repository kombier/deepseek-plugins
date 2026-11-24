# @local/dsh-mermaid-fence

让 DSH 聊天里的 ```` ```mermaid ```` 代码块自动渲染成精美的交互式图表卡片。

## 外观与交互

- **图卡与点阵画布**：顶栏左侧显示图标与规范化后的图表类型（流程图、时序图、状态图、饼图、类图等），右侧提供**缩放控制（`−` / `100%` / `+`）**、**全屏查看（`⤢`）**、**`图表 / 源码` 分段切换**与**复制源码**按钮；下方为细微工程点阵底纹画布。
- **语义化克制配色**：配色读取宿主浅色/深色设计 token 并做语义分层——常规节点采用清爽抬升卡片，参与者/存储节点采用柔和品牌蓝点缀，分支判断与备注框采用柔和暖色高亮，连线与生命线采用低噪石板灰，边标签渲染为圆角胶囊，饼图与多序列图内置协调色板。
- **原地源码切换与全屏检视**：点击 `源码` 在同一卡片内展开带行号的源码视图，顶栏位置固定不跳动；点击 `⤢` 通过原生 `<dialog>` 顶层模态框放大检视宽幅架构图（支持 `Esc` 或点击遮罩关闭）。
- **流式与容错兜底**：流式输出期间、图表语法有误或引擎加载失败时保持宿主原生代码块样式，并在底部静默给出状态提示。
- **本地安全渲染**：由包内懒加载分块 [Mermaid](https://mermaid.js.org/) 以 `securityLevel: 'strict'` 本地绘制，不向外部发送任何数据。

### 主题切换参数

在代码块语言后附加关键字可切换内置主题，不影响其他图表：

````markdown
```mermaid colorful
flowchart LR
  A --> B
```
````

- 默认（不附加关键字）：适配 DSH 浅色/深色主题的精调外观
- `colorful`（或 `多彩`）：Mermaid 原生 `default` 主题
- `plain`（或 `素色`、`简洁`）：Mermaid 原生 `neutral` 简洁灰白主题（已去除厚重投影）

## 结构

| 文件 | 作用 |
| --- | --- |
| `client.js` | 浏览器入口。向语言分键 slot `conversation.chat.markdown.fence` 注册 `mermaid` 层 |
| `client.mermaid.js` | 包内懒加载分块（`require.async('./client.mermaid.js')`），内含 Mermaid 12.3.0；由 `build.mjs` 生成 |
| `index.js` | 宿主半侧入口 |
| `cordis.patch.yml` | 插件配置行 `dsh-mermaid-fence` |
| `locale/`、`icon.svg` | 插件管理页展示的标题、说明与图标；运行时词典在 `client.js` 的 `MESSAGES` 中注册 |

## 重新生成分块

```sh
mkdir -p /tmp/mermaid-build && cd /tmp/mermaid-build && npm init -y && npm i mermaid@12 esbuild
node build.mjs /tmp/mermaid-build
```

## 许可

Mermaid 采用 MIT 许可，随 `client.mermaid.js` 原样分发。

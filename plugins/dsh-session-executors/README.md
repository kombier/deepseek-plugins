# @local/dsh-session-executors

DeepSeek Harness（DSH）会话级「执行器模式」插件，适配 DSH `0.2.2-rc.5`。

## 功能说明

- **默认关闭**：原生会话、模型选择器与发送路径完全不受影响，仅在输入框右侧工具栏展示一个轻量「执行器」切换按钮。
- **开启执行器模式**：通过 DSH 原生 `conversation.composer` chain 接管当前会话输入区，将原模型选择器替换为「**执行器 → 模型**」两级选择，按任务阶段手动在 **DSH 原生 / Antigravity CLI / Codex CLI** 之间交接执行权。
- **实时模型列表**：直接通过已安装的官方 CLI 读取真实可用模型（`agy models` 与 `codex debug models`），不做硬编码、不套用第三方目录。
- **独立原生会话与增量交接**：为每个 DSH 会话下的每个执行器分别保存 `{ nativeSessionId, confirmedThroughSeq }`。同一执行器连续对话直接通过原生 ID 续接（`agy --conversation <id>` / `codex exec resume <id>`），跨执行器切换时仅补充离开期间新增的可见历史。
- **合法写回同一时间线**：通过 `Session.append()` 将外部回合的用户输入与助手回复合法持久化到同一 DSH 会话；切回 DSH 原生模式后，原生模型下次请求可直接读取外部阶段的结果。
- **完全授权与生命周期安全**：外部 CLI 第一版统一采用各自原生免审批执行参数（仅作用于插件启动的子进程，不修改全局配置）；支持精准终止插件自有的进程组，卸载插件自动清理所有注册与进程。

## 目录结构

- `index.js`：Host 端 Cordis 插件入口（`TypertRemoteService` 认证授权 RPC、`ctx.storage` 持久化、`agent/pre-step` 原生回合协同、运行锁与清理）
- `client.js`：Browser 端 UI 插件入口（原生 `ctx.remote` 通信、原生模式切换按钮、外部模式 composer 接管与实时流式卡片）
- `lib/antigravity.mjs`：Antigravity CLI 适配层（`agy models`、`--output-format stream-json`、`--conversation` 续接）
- `lib/codex.mjs`：Codex CLI 适配层（`codex debug models`、`codex exec --json` / `resume` stdin 投递）
- `lib/handoff.mjs`：可见历史提取与按执行器独立游标的增量交接构造
- `lib/session-bridge.mjs`：DSH `Session` 读取与合法回合事件写回
- `lib/process-utils.mjs`：无 Shell 安全子进程启动、进程组终止、NDJSON 逐行解析与可执行文件定位

## 在 DSH 中安装

打开 DSH **设置 → 插件 → 添加插件（Add plugin）**，选择本目录 `plugins/dsh-session-executors` 即可。

## 环境变量覆盖（可选）

- `DSH_AGY_BIN`：自定义 `agy` 可执行文件路径（默认自动搜索 `PATH` 及 `~/.local/share/magpie-agy-cli/agy`）
- `DSH_CODEX_BIN`：自定义 `codex` 可执行文件路径（默认自动搜索 `PATH` 及 `/opt/homebrew/bin/codex`）

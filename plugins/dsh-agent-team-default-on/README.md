# @local/dsh-agent-team-default-on

为所有新建 DSH 根会话（含普通分叉会话）默认开启「智能体团队协作（Agent Teams）」。

## 功能说明

- 通过 `cordis.patch.yml` 覆盖宿主内置 `@deepseek-ai/dsh-agent-team` 配置行（`defaultEnabled: true`），新建会话初始即暴露共享任务板工具与团队协作提示词。
- 已有历史会话保持各自保存的开关状态不变；单个会话仍可在「模型与推理等级」菜单中随时手动关闭。
- 停用本插件后，后续新建会话恢复为默认关闭。

## 结构

| 文件 | 作用 |
| --- | --- |
| `cordis.patch.yml` | 覆盖 `agent-team` 配置项 `defaultEnabled: true` |
| `locale/`、`icon.svg` | 插件管理页展示的中英文名称、说明与图标 |

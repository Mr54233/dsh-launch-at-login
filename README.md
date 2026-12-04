# dsh-launch-at-login

DSH Desktop（Windows）开机自启管理插件。

## 入口

- 设置 → 通用 → 开机自启（一行开关）
- 设置 → 开机自启（独立页：启动 / 状态 / 说明）
- AI 工具 `autostart_manage`（enable / disable / status）

## 说明

- 开关与状态数据走宿主路由 `/plugins/dsh-launch-at-login/*`，AI 工具同一条链路。
- 开关是官方 `@deepseek-ai/dsh-client-ui-primitives` 的 Switch 组件本体，样式/主题跟随官方。
- 开启 = 写入 `HKCU\\...\\Run` 的 `DeepSeekHarness` 值；关闭 = 删除（幂等）。
- 配置：`allowManage: false` 时只读。

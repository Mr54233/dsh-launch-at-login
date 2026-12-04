# 开机自启 / Launch at login

管理 DeepSeek Harness 桌面版在 Windows 上的开机自启（当前用户）。

- 入口：设置 → 通用 → 开机自启；设置 → 开机自启（独立页）；AI 工具 `autostart_manage`（enable/disable/status）。
- 开启：向 `HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run` 写入值 `DeepSeekHarness`。
- 关闭：删除该值（幂等）。
- 开关组件为官方 primitives Switch 本体，主题跟随官方。
- 仅 Windows 桌面版环境生效；`allowManage: false` 时锁定只读。

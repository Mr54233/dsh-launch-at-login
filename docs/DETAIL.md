# 开机自启 / Launch at login

为当前 Windows 用户管理 DeepSeek Harness 桌面版登录启动项，不影响其他用户。

- 入口：设置 → 通用 → 开机自启；设置 → 开机自启；AI 工具 `autostart_manage`（enable/disable/status）。
- 开启设置当前用户 `HKCU\Software\Microsoft\Windows\CurrentVersion\Run` 中的 `DSH.LaunchAtLogin` 项，关闭移除该项。“已设置”不保证 Windows 登录时一定启动应用。
- 检测到本插件启动项异常时可修复或关闭；不属于本插件的冲突项会保留，不会覆盖或删除。读取或操作失败时检查注册表权限及应用路径，再重试，必要时先关闭再开启。
- 卸载保留启动项，重装后可识别并管理；不需要保留时请先关闭。
- 可信的旧版启动项会在探测时自动迁移：先持久备份，再删除并验证旧项、写入并验证新项。迁移失败时保留旧项并报告 `legacy-migration-failed`；“修复自启项”会重新执行 enable 以重试。已受管启动项的路径过期时报告 `target-mismatch`，可修复或关闭。`conflict` 和 `legacy-conflict` 表示无法确认归属的冲突项：插件不会覆盖、删除或自动迁移该冲突项。
- 仅 Windows 桌面版环境提供此功能。

## English

Manage the Windows desktop sign-in startup entry for the current user only. “Set up” does not guarantee Windows will launch the app. Disable the managed entry before uninstalling if it should not remain; otherwise it is retained and recognized after reinstall.

Trusted legacy entries migrate automatically during probing: the plugin makes a persistent backup, deletes and verifies the old entry, then writes and verifies the new entry. On failure it preserves the old entry and reports `legacy-migration-failed`; Repair retries enable. A stale owned entry reports `target-mismatch` and can be repaired or disabled. `conflict` and `legacy-conflict` identify entries whose ownership cannot be established; the plugin will not overwrite, delete, or automatically migrate those conflicting entries. If a read or operation fails, check registry permissions and the application path and retry; where appropriate, disable and re-enable it. Use Settings → General → Launch at login, Settings → Launch at login, or `autostart_manage`.

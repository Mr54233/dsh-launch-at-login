# dsh-launch-at-login

DSH Desktop（Windows）登录自启管理插件：在设置里一键开关当前用户的登录自启，并提供 `autostart_manage` AI 工具。

管理当前 Windows 用户的启动项，不修改其他用户的设置。

[![npm](https://img.shields.io/npm/v/dsh-launch-at-login)](https://www.npmjs.com/package/dsh-launch-at-login)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

## 安装

在 DSH 中打开 **插件 → 添加插件**，安装 npm 包：

```
dsh-launch-at-login
```

也可以在插件管理中直接安装本地目录（开发时使用）。

## 入口

- 设置 → 通用 → 开机自启，或设置 → 开机自启（独立页）。
- AI 工具 `autostart_manage`（enable / disable / status）。

## 状态与恢复

- 开启会设置当前用户的 `HKCU\Software\Microsoft\Windows\CurrentVersion\Run` 的 `DSH.LaunchAtLogin` 启动项；关闭会移除该项。显示“已设置”只表示启动项已设置，并不保证 Windows 登录时一定启动应用：系统设置、策略及应用路径等都可能影响启动。
- 若检测到本插件的启动项异常，可选择“修复自启项”或关闭。若存在不属于本插件的冲突项，插件不会覆盖或删除该项；请检查注册表后再试。读取或操作失败时检查当前用户的注册表权限及应用路径后重试；必要时先关闭再开启。
- 卸载插件会保留启动项，重装后可重新识别和管理；如不想保留，请在卸载前关闭。
- 可信的旧版启动项会在探测时自动迁移：先持久备份，再删除并验证旧项、写入并验证新项。迁移失败时保留旧项并报告 `legacy-migration-failed`；“修复自启项”会重新执行 enable 以重试。已受管启动项的路径过期时报告 `target-mismatch`，可修复或关闭。`conflict` 和 `legacy-conflict` 表示无法确认归属的冲突项：插件不会覆盖、删除或自动迁移该冲突项。

开关与状态经宿主 `/plugins/dsh-launch-at-login/*` 路由管理，AI 工具使用相同的后端操作。

## English

DSH Desktop manages a Windows sign-in startup entry only for the current user. Enabling configures an entry; “Set up” does not guarantee that Windows will launch the app. Disable it to remove the managed entry. Uninstalling the plugin leaves the entry in place so it can be recognized after reinstall; disable it first if it should not remain.

Trusted legacy entries migrate automatically during probing: the plugin makes a persistent backup, deletes and verifies the old entry, then writes and verifies the new entry. On failure it preserves the old entry and reports `legacy-migration-failed`; Repair retries enable. A stale owned entry reports `target-mismatch` and can be repaired or disabled. `conflict` and `legacy-conflict` identify entries whose ownership cannot be established; the plugin will not overwrite, delete, or automatically migrate those conflicting entries. If reading or changing the entry fails, check registry permissions and the application path, then retry; where appropriate, disable and re-enable it. Access the controls under Settings → General → Launch at login or Settings → Launch at login, or use `autostart_manage`.

## Install

Open **Plugins → Add plugin** in DSH and install the npm package:

```
dsh-launch-at-login
```

You can also install a local directory from the plugin manager during development.

## Requirements

- DeepSeek Harness Desktop `>=0.2.3-alpha.3` on Windows (`win32`).
- Only the desktop profile on Windows exposes the toggle; other platforms and profiles are ignored.

## Development

```
npm install
npm test
```

## License

[MIT](./LICENSE)

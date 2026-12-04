// lib/exe-path.js —— 推导桌面应用可执行文件路径（Windows）。
//
// Host 进程是 Electron 主进程的子进程，process.execPath 在桌面宿主里就是
// "D:\...\DeepSeek Harness.exe"（GUI 主程序本体）。web/CLI 环境下它是 node.exe，
// 不适合写进自启项；调用方先判定环境再使用。
import { dirname, join } from 'node:path';

/** 是否像 Windows 桌面主程序（按文件名判断，避免读盘）。 */
export function looksLikeDesktopExe(execPath, platform = process.platform) {
  if (platform !== 'win32' || typeof execPath !== 'string' || !execPath) return false;
  const name = execPath.split(/[\\/]+/).pop()?.toLowerCase() ?? '';
  return name.endsWith('.exe') && !name.startsWith('node') && !name.startsWith('electron.exe');
}

/** 从 execPath 推导同目录下的 DeepSeek Harness.exe（execPath 本身就是它时原样返回）。 */
export function resolveDesktopExe(execPath) {
  if (typeof execPath !== 'string' || !execPath) return '';
  const name = execPath.split(/[\\/]+/).pop()?.toLowerCase() ?? '';
  if (name === 'deepseek harness.exe') return execPath;
  return join(dirname(execPath), 'DeepSeek Harness.exe');
}

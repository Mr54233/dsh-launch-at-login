import { win32 } from 'node:path';
import { statSync } from 'node:fs';
export function looksLikeDesktopExe(path, platform = process.platform) {
  return platform === 'win32' && typeof path === 'string' && /^[a-z]:\\/i.test(path) && !/["\0\r\n]/.test(path) && win32.basename(path).toLowerCase() === 'deepseek harness.exe';
}
export function resolveDesktopExe(execPath) {
  if (typeof execPath !== 'string' || !execPath) return '';
  if (looksLikeDesktopExe(execPath, 'win32')) return execPath;
  return win32.join(win32.dirname(execPath), 'DeepSeek Harness.exe');
}
export function existingDesktopExe(path, platform = process.platform) {
  if (!looksLikeDesktopExe(path, platform)) return false;
  try { return statSync(path).isFile(); } catch { return false; }
}
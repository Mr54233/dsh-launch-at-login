// lib/registry.js —— Windows 当前用户开机自启（注册表 Run 键）读写，纯决策 + 可注入副作用。
//
// 目标键：HKCU\Software\Microsoft\Windows\CurrentVersion\Run
// 值名：DeepSeekHarness（REG_SZ），数据："D:\...\DeepSeek Harness.exe"
// 写入用 reg add /f（幂等），删除用 reg delete /f（不存在的值返回 1，按已清除处理），
// 查询用 reg query（值存在时输出含该值名与数据行）。
// reg.exe 位于 System32，PATH 不可用时用绝对路径兜底。

import { spawn } from 'node:child_process';
import { join } from 'node:path';

export const RUN_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
export const VALUE_NAME = 'DeepSeekHarness';

/** reg.exe 的绝对路径兜底（PATH 里拿不到时用）。 */
export function regExecutable(env = process.env) {
  const sysRoot = env.SystemRoot || env.SYSTEMROOT || 'C:\\Windows';
  return join(sysRoot, 'System32', 'reg.exe');
}

/** 读取注册表值；不存在返回 null。其余失败抛错，让调用方转成失败结果。 */
export async function readRunValue(deps = {}) {
  const spawnFn = deps.spawn || spawn;
  const reg = deps.reg || regExecutable();
  let stdout;
  try {
    stdout = await runReg(spawnFn, reg, ['query', RUN_KEY, '/v', VALUE_NAME]);
  } catch (error) {
    // reg query 查不存在的值时退出码为 1 且消息含 "unable to find"（中文系统为乱码），
    // 按“不存在”处理；其它失败继续抛。
    if (/unable to find|exited with 1/i.test(String(error?.message ?? '')) && !/denied|access/i.test(String(error?.message ?? ''))) return null;
    throw error;
  }
  const line = stdout.split(/\r?\n/).find((l) => l.includes(VALUE_NAME));
  if (!line) return null;
  const match = line.match(/REG_[^\s]+\s+(.*)$/);
  return match ? match[1].trim() : null;
}

/** 写入（覆盖）注册表值；返回写入后的值。 */
export async function writeRunValue(data, deps = {}) {
  const spawnFn = deps.spawn || spawn;
  const reg = deps.reg || regExecutable();
  await runReg(spawnFn, reg, ['add', RUN_KEY, '/v', VALUE_NAME, '/t', 'REG_SZ', '/d', data, '/f']);
  return readRunValue(deps);
}

/** 删除注册表值；值本就不存在也算成功（幂等）。 */
export async function clearRunValue(deps = {}) {
  const spawnFn = deps.spawn || spawn;
  const reg = deps.reg || regExecutable();
  try {
    await runReg(spawnFn, reg, ['delete', RUN_KEY, '/v', VALUE_NAME, '/f']);
  } catch (error) {
    // reg delete 删除不存在的值时退出码为 1 且消息含 "unable to find"（本地化文案可能乱码）。
    // 判据改为「删除失败后再读一次」：读回仍为 null 视为已清除；读回有值或读失败则抛。
    const message = String(error?.message ?? '');
    if (!/unable to find|exited with 1/i.test(message)) throw error;
    const remaining = await readRunValue(deps).catch(() => undefined);
    if (remaining !== null) throw error;
    return null;
  }
  return readRunValue(deps);
}

/** 执行一条 reg 命令，退出码 0 时 resolve stdout，否则 reject（消息含 stderr）。 */
function runReg(spawnFn, reg, args) {
  return new Promise((resolve, reject) => {
    const child = spawnFn(reg, args, { windowsHide: true });
    let out = '';
    let err = '';
    child.stdout?.on('data', (d) => { out += String(d); });
    child.stderr?.on('data', (d) => { err += String(d); });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve(out);
      else reject(new Error(`reg ${args[0]} exited with ${code}: ${err.trim() || out.trim()}`));
    });
  });
}

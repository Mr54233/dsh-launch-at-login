import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { open, readFile, mkdir, unlink } from 'node:fs/promises';

export const RUN_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
export const VALUE_NAME = 'DSH.LaunchAtLogin';
export const LEGACY_VALUE_NAME = 'DeepSeekHarness';
export function regExecutable(env = process.env) { return join(env.SystemRoot || env.SYSTEMROOT || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'); }
const script = fileURLToPath(new URL('./registry-native.ps1', import.meta.url));
const same = (a, b) => a === null ? b === null : b !== null && a.type === b.type && a.data === b.data;
const encode = (s) => Buffer.from(s + '\0', 'utf16le').toString('base64');
const stringValue = (s) => ({ type: 1, data: encode(s) });
function decode(v) {
  if (!v || v.type !== 1) return null;
  const b = Buffer.from(v.data, 'base64');
  if (b.length < 2 || b.length % 2 || b.readUInt16LE(b.length - 2) !== 0) return null;
  const s = b.subarray(0, -2).toString('utf16le');
  return !s.includes('\0') && encode(s) === v.data ? s : null;
}
function owned(v) {
  const s = decode(v);
  return s !== null && /^"[a-z]:\\[^"\r\n]*\\DeepSeek Harness\.exe"$/i.test(s);
}
function run(op, name, value, deps = {}) {
  return new Promise((resolve, reject) => {
    const exe = deps.reg || regExecutable();
    const args = ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, op, name];
    if (value) args.push(String(value.type), value.data);
    let child; try { child = (deps.spawn || spawn)(exe, args, { windowsHide: true }); } catch (e) { reject(e); return; }
    let out = '', err = '', settled = false, terminationError = null;
    const finish = (error, result) => { if (settled) return; settled = true; clearTimeout(timer); error ? reject(error) : resolve(result); };
    const stop = reason => { if (!terminationError) { terminationError = new Error(reason); child.kill(); } };
    const timer = setTimeout(() => stop('registry-command-timeout'), 10000);
    child.stdout?.on('data', x => { if (terminationError) return; out += x; if (out.length > 1048576) stop('registry-output-too-large'); });
    child.stderr?.on('data', x => { if (terminationError) return; err += x; if (err.length > 65536) stop('registry-output-too-large'); });
    child.on('error', e => finish(e));
    child.on('close', code => { if (terminationError) return finish(terminationError); if (code !== 0) return finish(new Error(`registry-command-failed: ${err.trim().slice(0, 512)}`)); try { finish(null, JSON.parse(out)); } catch { finish(new Error('registry-invalid-response')); } });
  });
}
async function get(name, deps) { const v = await run('get', name, null, deps); if (v === null) return null; if (!Number.isInteger(v.type) || typeof v.data !== 'string' || Buffer.from(v.data, 'base64').toString('base64') !== v.data) throw new Error('registry-invalid-response'); return v; }
async function set(name, value, deps) { await run('set', name, value, deps); if (!same(await get(name, deps), value)) throw new Error('registry-write-verification-failed'); }
async function del(name, expected, deps) { if (!same(await get(name, deps), expected)) throw new Error('registry-conflict'); if (expected !== null) await run('delete', name, null, deps); if (await get(name, deps) !== null) throw new Error('registry-delete-verification-failed'); }
function journalPath(deps) { const root = deps.localAppData || process.env.LOCALAPPDATA; if (!root) throw new Error('backup-location-unavailable'); return join(root, 'dsh-launch-at-login', 'migration.json'); }
async function loadJournal(deps) { try { const s = await readFile(journalPath(deps), 'utf8'); if (s.length > 1048576) throw new Error('backup-invalid'); const j = JSON.parse(s); if (j.version !== 1 || !owned(j.old) || !owned(j.next)) throw new Error('backup-invalid'); return j; } catch (e) { if (e.code === 'ENOENT') return null; throw e; } }
async function saveJournal(j, deps) { const path = journalPath(deps); await mkdir(join(path, '..'), { recursive: true }); const f = await open(path, 'wx', 0o600); try { await f.writeFile(JSON.stringify(j), 'utf8'); await f.sync(); } finally { await f.close(); } const check = await loadJournal(deps); if (!same(check.old, j.old) || !same(check.next, j.next)) throw new Error('backup-verification-failed'); }
async function recover(deps) {
  const j = await loadJournal(deps); if (!j) return;
  let current = await get(VALUE_NAME, deps); let old = await get(LEGACY_VALUE_NAME, deps);
  if (same(current, j.next) && old === null) { await unlink(journalPath(deps)); return; }
  if (current !== null && !same(current, j.next)) throw new Error('recovery-conflict');
  if (old !== null && !same(old, j.old)) throw new Error('recovery-conflict');
  if (current !== null) await del(VALUE_NAME, current, deps);
  if (await get(VALUE_NAME, deps) !== null) throw new Error('recovery-delete-failed');
  if (old === null) await set(LEGACY_VALUE_NAME, j.old, deps);
  if (!same(await get(LEGACY_VALUE_NAME, deps), j.old)) throw new Error('recovery-restore-failed');
  await unlink(journalPath(deps));
}
let queue = Promise.resolve();
function serial(fn) { const p = queue.then(fn, fn); queue = p.catch(() => {}); return p; }
export async function inspectRunState(deps = {}) { return serial(async () => { await recover(deps); const v = await get(VALUE_NAME, deps); const old = await get(LEGACY_VALUE_NAME, deps); if (v && !owned(v)) return { enabled: false, target: '', issue: 'conflict' }; if (old && !owned(old)) return { enabled: !!v, target: decode(v) || '', issue: 'legacy-conflict' }; return { enabled: !!v || !!old, target: decode(v || old) || '', issue: old ? 'legacy' : undefined }; }); }
export async function readRunValue(deps = {}) { const state = await inspectRunState(deps); return state.enabled ? state.target : null; }
export async function writeRunValue(data, deps = {}) { return serial(async () => {
  const next = stringValue(data); if (!owned(next)) throw new Error('invalid-target'); await recover(deps);
  const current = await get(VALUE_NAME, deps); const old = await get(LEGACY_VALUE_NAME, deps);
  if (current && !owned(current)) throw new Error('conflict'); if (old && !owned(old)) throw new Error('legacy-conflict');
  if (old) { if (current) throw new Error('migration-conflict'); const j = { version: 1, old, next }; await saveJournal(j, deps); try { await del(LEGACY_VALUE_NAME, old, deps); if (await get(VALUE_NAME, deps) !== null) throw new Error('conflict'); await set(VALUE_NAME, next, deps); await unlink(journalPath(deps)); } catch (e) { try { await recover(deps); } catch (recovery) { throw new Error(`migration-failed: ${e.message}; recovery-failed: ${recovery.message}`); } throw e; } }
  else { if (!same(await get(VALUE_NAME, deps), current)) throw new Error('conflict'); await set(VALUE_NAME, next, deps); }
  return data;
}); }
export async function clearRunValue(deps = {}) { return serial(async () => { await recover(deps); const current = await get(VALUE_NAME, deps); const old = await get(LEGACY_VALUE_NAME, deps); if (current && !owned(current)) throw new Error('conflict'); if (old && !owned(old)) throw new Error('legacy-conflict'); if (old) await del(LEGACY_VALUE_NAME, old, deps); if (current) await del(VALUE_NAME, current, deps); return null; }); }

import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { inspectRunState, readRunValue, writeRunValue, clearRunValue, VALUE_NAME, LEGACY_VALUE_NAME } from '../lib/registry.js';
import { inspectRequest } from '../lib/guard.js';
import { createAutostartTool, planAction } from '../lib/agent-tool.js';
import { apply } from '../lib/index.js';

// Fake the native helper protocol; no real registry is touched.
const raw = (s) => ({ type: 1, data: Buffer.from(s + '\0', 'utf16le').toString('base64') });
const target = '"C:\\App\\DeepSeek Harness.exe"';
function fakeRegistry(initial = {}, fault = () => null) {
  const values = new Map(Object.entries(initial)); const calls = [];
  const spawn = (exe, args, options) => {
    const i = args.indexOf('-File'); const [op, name, type, data] = args.slice(i + 2);
    calls.push({ op, name, exe, options });
    const child = new EventEmitter(); child.stdout = new EventEmitter(); child.stderr = new EventEmitter(); child.kill = () => true;
    queueMicrotask(() => {
      const failure = fault(op, name, calls.length, values);
      if (failure) { child.stderr.emit('data', failure); child.emit('close', 1); return; }
      if (op === 'set') values.set(name, { type: Number(type), data });
      if (op === 'delete') values.delete(name);
      child.stdout.emit('data', JSON.stringify(op === 'get' ? values.get(name) ?? null : true)); child.emit('close', 0);
    });
    return child;
  };
  return { values, calls, spawn };
}
test('registry writes, verifies, reads and deletes through injected helper', async () => {
  const fake = fakeRegistry(); const deps = { spawn: fake.spawn, reg: 'fake' };
  assert.equal(await readRunValue(deps), null);
  assert.equal(await writeRunValue(target, deps), target);
  assert.equal(await readRunValue(deps), target);
  assert.equal(await clearRunValue(deps), null);
  assert.equal(await readRunValue(deps), null);
  assert.ok(fake.calls.some(c => c.op === 'set')); assert.ok(fake.calls.some(c => c.op === 'delete'));
  assert.ok(fake.calls.every(c => c.exe === 'fake' && c.options.windowsHide));
});
test('registry rejects helper errors, invalid targets and foreign values', async () => {
  const fake = fakeRegistry({}, () => 'access denied');
  await assert.rejects(readRunValue({ spawn: fake.spawn }), /denied/i);
  await assert.rejects(writeRunValue('not-a-target', { spawn: fake.spawn }), /invalid-target/);
  const foreign = fakeRegistry({ [VALUE_NAME]: raw('foreign') });
  await assert.rejects(clearRunValue({ spawn: foreign.spawn }), /conflict/);
  assert.equal(foreign.values.get(VALUE_NAME).data, raw('foreign').data);
});
test('registry detects failed write and delete readback', async () => {
  const fake = fakeRegistry({}, (op, name, n, values) => { if (op === 'get' && values.has(name)) values.delete(name); return null; });
  await assert.rejects(writeRunValue(target, { spawn: fake.spawn }), /verification-failed/);
  const existing = fakeRegistry({ [VALUE_NAME]: raw(target) }, (op, name, n, values) => { if (op === 'delete') queueMicrotask(() => values.set(name, raw(target))); return null; });
  await assert.rejects(clearRunValue({ spawn: existing.spawn }), /verification-failed/);
});

test('legacy value migration leaves the new value and removes old value', async () => {
  const fs = await import('node:fs/promises'); const { tmpdir } = await import('node:os'); const { join } = await import('node:path'); const dir = await fs.mkdtemp(join(tmpdir(), 'dsh-launch-test-'));
  const { LEGACY_VALUE_NAME } = await import('../lib/registry.js'); const fake = fakeRegistry({ [LEGACY_VALUE_NAME]: raw(target) });
  const deps = { spawn: fake.spawn, reg: 'fake', localAppData: dir };
  assert.equal(await writeRunValue(target, deps), target);
  assert.equal(fake.values.has(LEGACY_VALUE_NAME), false); assert.ok(fake.values.has(VALUE_NAME));
  await fs.rm(dir, { recursive: true, force: true });
});
test('migration interruption attempts journal recovery and restores legacy value', async () => {
  const fs = await import('node:fs/promises'); const { tmpdir } = await import('node:os'); const { join } = await import('node:path'); const dir = await fs.mkdtemp(join(tmpdir(), 'dsh-launch-test-'));
  const { LEGACY_VALUE_NAME } = await import('../lib/registry.js'); let failed = false;
  const fake = fakeRegistry({ [LEGACY_VALUE_NAME]: raw(target) }, (op) => { if (op === 'set' && !failed) { failed = true; return 'interrupted'; } return null; });
  const deps = { spawn: fake.spawn, reg: 'fake', localAppData: dir };
  await assert.rejects(writeRunValue(target, deps), /interrupted/);
  assert.deepEqual(fake.values.get(LEGACY_VALUE_NAME), raw(target)); assert.equal(fake.values.has(VALUE_NAME), false);
  await fs.rm(dir, { recursive: true, force: true });
});
test('registry mutations are serialized when called concurrently', async () => {
  let active = 0; let maxActive = 0; const fake = fakeRegistry();
  const spawn = (exe, args, options) => { active++; maxActive = Math.max(maxActive, active); const child = fake.spawn(exe, args, options); const emit = child.emit.bind(child); child.emit = (...a) => { if (a[0] === 'close') active--; return emit(...a); }; return child; };
  const deps = { spawn, reg: 'fake' }; await Promise.all([writeRunValue(target, deps), clearRunValue(deps)]);
  assert.equal(maxActive, 1); assert.equal(fake.values.size, 0);
});

test('helper timeout kills the injected child and rejects', async () => {
  let killed = false; const realSetTimeout = globalThis.setTimeout;
  globalThis.setTimeout = (fn, ms, ...args) => realSetTimeout(fn, ms === 10000 ? 1 : ms, ...args);
  try {
    const spawn = () => { const child = new EventEmitter(); child.stdout = new EventEmitter(); child.stderr = new EventEmitter(); child.kill = () => { killed = true; child.emit('close', -1); }; return child; };
    await assert.rejects(readRunValue({ spawn, reg: 'fake' }), /timeout/); assert.equal(killed, true);
  } finally { globalThis.setTimeout = realSetTimeout; }
});
test('recovery restores an interrupted migration journal', async () => {
  const fs = await import('node:fs/promises'); const { tmpdir } = await import('node:os'); const { join } = await import('node:path'); const dir = await fs.mkdtemp(join(tmpdir(), 'dsh-launch-test-'));
  try {
    const folder = join(dir, 'dsh-launch-at-login'); await fs.mkdir(folder);
    await fs.writeFile(join(folder, 'migration.json'), JSON.stringify({ version: 1, old: raw(target), next: raw(target) }));
    const fake = fakeRegistry();
    const state = await inspectRunState({ spawn: fake.spawn, reg: 'fake', localAppData: dir });
    assert.equal(state.issue, 'legacy'); assert.deepEqual(fake.values.get(LEGACY_VALUE_NAME), raw(target)); assert.equal(fake.values.has(VALUE_NAME), false);
    await assert.rejects(fs.access(join(folder, 'migration.json')), { code: 'ENOENT' });
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});
test('completed migration journal keeps new value and removes backup', async () => {
  const fs = await import('node:fs/promises'); const { tmpdir } = await import('node:os'); const { join } = await import('node:path'); const dir = await fs.mkdtemp(join(tmpdir(), 'dsh-launch-test-'));
  try {
    const folder = join(dir, 'dsh-launch-at-login'); await fs.mkdir(folder);
    const journal = join(folder, 'migration.json');
    await fs.writeFile(journal, JSON.stringify({ version: 1, old: raw(target), next: raw(target) }));
    const fake = fakeRegistry({ [VALUE_NAME]: raw(target) });
    const state = await inspectRunState({ spawn: fake.spawn, reg: 'fake', localAppData: dir });
    assert.equal(state.enabled, true); assert.equal(state.target, target); assert.equal(state.issue, undefined);
    assert.deepEqual(fake.values.get(VALUE_NAME), raw(target)); assert.equal(fake.values.has(LEGACY_VALUE_NAME), false);
    assert.equal(fake.calls.some(call => call.op !== 'get'), false);
    await assert.rejects(fs.access(journal), { code: 'ENOENT' });
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test('guard checks peer, host and origin independently', () => {
  const req = (peer, headers = {}) => ({ socket: { remoteAddress: peer }, headers });
  assert.equal(inspectRequest(req('127.0.0.1', { host: 'localhost:123', origin: 'http://localhost:123' })).trusted, true);
  assert.equal(inspectRequest(req('::1')).trusted, true);
  assert.equal(inspectRequest(req('192.0.2.1')).trusted, false);
  assert.equal(inspectRequest(req('127.0.0.1', { host: 'example.com' })).trusted, false);
  assert.equal(inspectRequest(req('127.0.0.1', { host: 'localhost:123', origin: 'http://localhost:456' })).trusted, false);
  assert.equal(inspectRequest(req('127.0.0.1', { origin: 'null' })).trusted, false);
});

test('tool validates action, platform, environment and hook errors', async () => {
  assert.deepEqual(planAction({}), { error: 'missing-action' });
  assert.deepEqual(planAction({ action: 'other' }), { error: 'invalid-action' });
  const hooks = { supportedPlatform: () => true, environment: () => 'desktop', inspect: async () => ({ enabled: false }), enable: async () => ({ ok: false, reason: 'denied' }), disable: async () => ({ ok: true }) };
  const tool = createAutostartTool(hooks);
  assert.equal(tool.isConcurrencySafe(), false);
  assert.equal((await tool.execute({ action: 'enable' })).reason, 'denied');
  assert.equal((await tool.execute({ action: 'status' })).enabled, false);
  assert.equal((await tool.execute({ action: 'disable' })).enabled, false);
  hooks.environment = () => 'web';
  assert.equal((await tool.execute({ action: 'enable' })).reason, 'non-desktop');
  hooks.supportedPlatform = () => false;
  assert.equal((await tool.execute({ action: 'enable' })).reason, 'unsupported-platform');
});

function routes(config, deps) {
  const registered = new Map();
  const ctx = { get: () => undefined, inject(names, fn) {
    if (names[0] !== 'webServer') return;
    fn({ webServer: { register(route) { registered.set(route.path, route.handler); return () => {}; } }, effect(fn) { fn(); } });
  } };
  apply(ctx, config, deps);
  return registered;
}
function response() {
  return { writeHead(status, headers) { this.status = status; this.headers = headers; }, end(body) { this.body = body; } };
}
test('route guard and method failures never touch registry', async () => {
  const state = routes().get('/plugins/dsh-launch-at-login/state');
  let res = response();
  await state({ method: 'GET', headers: {}, socket: { remoteAddress: '192.0.2.1' } }, res);
  assert.equal(res.status, 403);
  res = response();
  await state({ method: 'DELETE', headers: {}, socket: { remoteAddress: '127.0.0.1' } }, res);
  assert.equal(res.status, 405);
  assert.match(res.headers.allow, /GET/);
});

function request(method, url = '/plugins/dsh-launch-at-login/state', headers = {}, chunks = []) {
  const req = new EventEmitter(); req.method = method; req.url = url; req.headers = headers; req.socket = { remoteAddress: '127.0.0.1' }; req.destroy = () => { req.destroyed = true; };
  queueMicrotask(() => { if (chunks !== null) { for (const chunk of chunks) req.emit('data', chunk); req.emit('end'); } }); return req;
}
const desktopDeps = (overrides = {}) => ({ environment: () => 'desktop', supportedPlatform: () => true, deriveExe: () => 'C:\\DeepSeek Harness.exe', inspect: async () => ({ enabled: false, target: '' }), enable: async () => ({ ok: true, target: 'x' }), disable: async () => ({ ok: true }), ...overrides });
test('state route strictly validates query and JSON enabled inputs', async () => {
  const state = routes(undefined, desktopDeps()).get('/plugins/dsh-launch-at-login/state');
  for (const make of [() => request('POST', '/plugins/dsh-launch-at-login/state?enabled=TRUE'), () => request('POST', '/plugins/dsh-launch-at-login/state?enabled=1&x=0'), () => request('POST', undefined, { 'content-type': 'application/json' }, ['{"enabled":true,"extra":1}']), () => request('POST', undefined, { 'content-type': 'text/plain' }, ['true'])]) { const res = response(); await state(make(), res); assert.equal(res.status, 400); }
});
test('state route enforces body size and timeout', async () => {
  const state = routes(undefined, desktopDeps()).get('/plugins/dsh-launch-at-login/state');
  let res = response(); await state(request('POST', undefined, { 'content-type': 'application/json' }, ['x'.repeat(4097)]), res); assert.equal(res.status, 413);
  const realSetTimeout = globalThis.setTimeout; globalThis.setTimeout = (fn, ms, ...args) => realSetTimeout(fn, ms === 5000 ? 1 : ms, ...args);
  try { res = response(); const pending = request('POST', undefined, { 'content-type': 'application/json' }, null); await state(pending, res); assert.equal(res.status, 408); } finally { globalThis.setTimeout = realSetTimeout; }
});
test('state route maps operation and read failures to 500', async () => {
  const failed = routes(undefined, desktopDeps({ enable: async () => ({ ok: false, reason: 'write-failed' }), inspect: async () => ({ enabled: false, target: '', issue: 'conflict' }) })).get('/plugins/dsh-launch-at-login/state');
  let res = response(); await failed(request('POST', '/plugins/dsh-launch-at-login/state?enabled=1'), res); assert.equal(res.status, 500); assert.equal(JSON.parse(res.body).reason, 'write-failed');
  const readFailed = routes(undefined, desktopDeps({ inspect: async () => ({ error: 'boom' }) })).get('/plugins/dsh-launch-at-login/state');
  res = response(); await readFailed(request('GET'), res); assert.equal(res.status, 500); assert.equal(JSON.parse(res.body).reason, 'read-failed');
});
test('GET probe and state auto-migrate recognized legacy values', async () => {
  let calls = 0; const deps = desktopDeps({ inspect: async () => (++calls === 1 ? { enabled: true, target: 'legacy', issue: 'legacy' } : { enabled: true, target: 'new' }) });
  const registered = routes(undefined, deps); const probe = registered.get('/plugins/dsh-launch-at-login/environment'); const res = response(); await probe(request('GET', '/plugins/dsh-launch-at-login/environment'), res); assert.equal(res.status, 200); assert.equal(JSON.parse(res.body).anomaly, null); assert.equal(calls, 2);
});
test('HTTP reports failed automatic migration as an anomaly', async () => {
  let attempts = 0;
  const deps = desktopDeps({ inspect: async () => ({ enabled: true, target: 'legacy', issue: 'legacy' }), enable: async () => { attempts++; return { ok: false, reason: 'denied' }; } });
  const registered = routes(undefined, deps);
  for (const path of ['/plugins/dsh-launch-at-login/environment', '/plugins/dsh-launch-at-login/state']) {
    const res = response(); await registered.get(path)(request('GET', path), res);
    assert.equal(res.status, 200); const body = JSON.parse(res.body);
    assert.equal(body.anomaly, 'legacy-migration-failed'); assert.equal(body.enabled, true); assert.equal(body.target, 'legacy');
  }
  assert.equal(attempts, 2);
});

test('unknown legacy values are preserved and reported as conflict', async () => {
  const foreign = fakeRegistry({ [LEGACY_VALUE_NAME]: raw('not-owned') });
  const state = await inspectRunState({ spawn: foreign.spawn, reg: 'fake' });
  assert.equal(state.enabled, false);
  assert.equal(state.issue, 'legacy-conflict');
  assert.equal(foreign.values.has(LEGACY_VALUE_NAME), true);
});

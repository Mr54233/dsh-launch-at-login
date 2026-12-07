import { inspectRunState, writeRunValue, clearRunValue, VALUE_NAME } from './registry.js';
import { looksLikeDesktopExe, resolveDesktopExe, existingDesktopExe } from './exe-path.js';
import { detectEnvironment, supportedPlatform } from './environment.js';
import { inspectRequest } from './guard.js';
import { createAutostartTool } from './agent-tool.js';
export const name = 'dsh-launch-at-login';
function sendJson(res, status, payload) { res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(payload)); }
function anomaly(state) { return state.issue || null; }
async function inspectState() { try { const state = await inspectRunState(); const expected = deriveExe(); return { ...state, issue: state.issue || (state.enabled && !expected ? 'exe-not-found' : state.enabled && state.target.toLowerCase() !== `"${expected}"`.toLowerCase() ? 'target-mismatch' : undefined) }; } catch (error) { return { error: String(error?.message ?? error) }; } }
function deriveExe() { const exe = looksLikeDesktopExe(process.execPath) ? process.execPath : resolveDesktopExe(process.execPath); return existingDesktopExe(exe) ? exe : ''; }
async function enableAutostart() { const exe = deriveExe(); if (!exe) return { ok: false, reason: 'exe-not-found' }; const data = `"${exe}"`; try { await writeRunValue(data); return { ok: true, target: data }; } catch (error) { return { ok: false, reason: String(error?.message ?? error) }; } }
async function disableAutostart() { try { await clearRunValue(); return { ok: true }; } catch (error) { return { ok: false, reason: String(error?.message ?? error) }; } }
function readBody(req, max = 4096, timeoutMs = 5000) { return new Promise((resolve, reject) => { let raw = ''; let settled = false; const finish = (error, value) => { if (settled) return; settled = true; clearTimeout(timer); error ? reject(error) : resolve(value); }; const timer = setTimeout(() => finish(new Error('body-timeout')), timeoutMs); req.on('data', chunk => { if (settled) return; raw += chunk.toString('utf8'); if (Buffer.byteLength(raw) > max) finish(new Error('body-too-large')); }); req.on('end', () => finish(null, raw)); req.on('error', finish); }); }
async function inputEnabled(req) { if (typeof req.url !== 'string' || req.url.length > 2048) throw new Error('invalid-url'); const u = new URL(req.url, `http://${req.headers.host ?? '127.0.0.1'}`); const keys = [...u.searchParams.keys()]; if (keys.length) { if (req.headers['transfer-encoding'] || (req.headers['content-length'] && req.headers['content-length'] !== '0')) throw new Error('unexpected-body'); if (keys.length !== 1 || keys[0] !== 'enabled' || u.searchParams.getAll('enabled').length !== 1) throw new Error('invalid-query'); const x = u.searchParams.get('enabled'); if (x === '1' || x === 'true') return true; if (x === '0' || x === 'false') return false; throw new Error('invalid-enabled'); } const type = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase(); if (type !== 'application/json') throw new Error('invalid-content-type'); const parsed = JSON.parse(await readBody(req)); if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || Object.keys(parsed).length !== 1 || typeof parsed.enabled !== 'boolean') throw new Error('invalid-body'); return parsed.enabled; }
export function apply(ctx, config = {}, deps = {}) {
  const operations = {
    inspect: deps.inspect || inspectState,
    enable: deps.enable || enableAutostart,
    disable: deps.disable || disableAutostart,
    environment: deps.environment || (() => detectEnvironment(ctx)),
    supportedPlatform: deps.supportedPlatform || (() => supportedPlatform()),
    deriveExe: deps.deriveExe || deriveExe,
  };
  const inspectManaged = async () => {
    let state = await operations.inspect();
    if (state && state.issue === 'legacy' && !state.error && operations.supportedPlatform() && operations.environment() === 'desktop' && operations.deriveExe()) {
      const migrated = await operations.enable();
      if (migrated && migrated.ok) state = await operations.inspect();
      else state = { ...state, issue: 'legacy-migration-failed', migrationError: migrated?.reason || 'migration-failed' };
    }
    return state;
  };
  ctx.inject(['webServer'], hostCtx => {
    hostCtx.effect(() => {
      const registrations = [
        hostCtx.webServer.register({ kind: 'exact', path: '/plugins/dsh-launch-at-login/environment', handler: async (req, res) => {
          const guard = inspectRequest(req); if (!guard.trusted) return sendJson(res, 403, { ok: false, reason: 'untrusted', notes: guard.notes });
          if (req.method !== 'GET') { res.writeHead(405, { allow: 'GET' }); return res.end(); }
          const state = await inspectManaged(); return sendJson(res, 200, { ok: true, environment: operations.environment(), platform: process.platform, manageable: operations.supportedPlatform() && operations.environment() === 'desktop', derivedExe: operations.deriveExe(), valueName: VALUE_NAME, enabled: state.error ? undefined : state.enabled, target: state.error ? undefined : state.target, anomaly: state.error ? 'read-failed' : anomaly(state), readError: state.error });
        }}),
        hostCtx.webServer.register({ kind: 'exact', path: '/plugins/dsh-launch-at-login/state', handler: async (req, res) => {
          const guard = inspectRequest(req); if (!guard.trusted) return sendJson(res, 403, { ok: false, reason: 'untrusted', notes: guard.notes });
          if (req.method === 'GET') { const state = await inspectManaged(); if (state.error) return sendJson(res, 500, { ok: false, reason: 'read-failed', error: state.error, anomaly: 'read-failed' }); return sendJson(res, 200, { ok: true, ...state, anomaly: anomaly(state) }); }
          if (req.method !== 'POST') { res.writeHead(405, { allow: 'GET, POST' }); return res.end(); }
          if (!operations.supportedPlatform()) return sendJson(res, 409, { ok: false, reason: 'unsupported-platform' }); if (operations.environment() !== 'desktop') return sendJson(res, 409, { ok: false, reason: 'non-desktop' });
          let enabled; try { enabled = await inputEnabled(req); } catch (error) { return sendJson(res, error.message === 'body-too-large' ? 413 : error.message === 'body-timeout' ? 408 : 400, { ok: false, reason: error.message || 'invalid-input' }); }
          const result = enabled ? await operations.enable() : await operations.disable(); if (!result.ok) { const state = await operations.inspect(); return sendJson(res, 500, { ok: false, reason: result.reason, anomaly: state.issue || null, enabled: state.enabled, target: state.target }); }
          const state = await inspectManaged(); if (state.error) return sendJson(res, 500, { ok: false, reason: 'read-failed', error: state.error }); return sendJson(res, 200, { ok: true, ...state, anomaly: anomaly(state) });
        }}),
      ]; return () => registrations.forEach(dispose => dispose());
    }, 'dsh-launch-at-login: routes');
  });
  ctx.inject(['tools'], toolCtx => { toolCtx.effect(() => { const tools = toolCtx.tools || (typeof toolCtx.get === 'function' ? toolCtx.get('tools') : undefined); if (!tools || typeof tools.register !== 'function') return () => {}; return tools.register(createAutostartTool({ environment: operations.environment, supportedPlatform: operations.supportedPlatform, inspect: inspectManaged, enable: operations.enable, disable: operations.disable })); }, 'dsh-launch-at-login: agent tool'); });
}

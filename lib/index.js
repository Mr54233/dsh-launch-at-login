// lib/index.js —— 宿主半边：开机自启状态查询/开关操作 + HTTP 路由 + agent 工具。
//
// 路由（exact，register 返回 disposer，全部过围栏）：
//   GET  /plugins/dsh-launch-at-login/environment  探测口：环境/平台/当前自启状态/推导 exe
//   GET|POST /plugins/dsh-launch-at-login/state    状态与开关（GET 读；POST ?enabled=1|0 写）
// 写入目标：HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run 的
//   DeepSeekHarness 值，数据为带引号的桌面 exe 绝对路径。
import { spawn } from 'node:child_process';
import { readRunValue, writeRunValue, clearRunValue, VALUE_NAME } from './registry.js';
import { looksLikeDesktopExe, resolveDesktopExe } from './exe-path.js';
import { detectEnvironment, supportedPlatform } from './environment.js';
import { inspectRequest } from './guard.js';
import { createAutostartTool } from './agent-tool.js';

export const name = 'dsh-launch-at-login';

function sendJson(res, status, payload) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(payload));
}

/** 当前自启状态：enabled + 实际值；读注册表失败时返回 { error }。 */
async function inspectState() {
  try {
    const value = await readRunValue();
    return { enabled: value !== null, target: value ?? '' };
  } catch (error) {
    return { error: String(error?.message ?? error) };
  }
}

/** 推导要写入的 exe 路径：宿主自身（桌面构建）优先。 */
function deriveExe() {
  const execPath = process.execPath;
  if (looksLikeDesktopExe(execPath)) return execPath;
  return resolveDesktopExe(execPath);
}

/** 开启自启：写注册表值。返回 { ok, target } 或 { ok:false, reason }。 */
async function enableAutostart() {
  const exe = deriveExe();
  if (!exe || !looksLikeDesktopExe(exe)) {
    return { ok: false, reason: 'exe-not-found' };
  }
  const data = `"${exe}"`;
  try {
    const written = await writeRunValue(data);
    return { ok: true, target: written ?? data };
  } catch (error) {
    return { ok: false, reason: String(error?.message ?? error) };
  }
}

/** 关闭自启：删注册表值（幂等）。 */
async function disableAutostart() {
  try {
    await clearRunValue();
    return { ok: true };
  } catch (error) {
    return { ok: false, reason: String(error?.message ?? error) };
  }
}

function readBody(req) {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (chunk) => { raw += String(chunk); });
    req.on('end', () => resolve(raw));
    req.on('error', () => resolve(''));
  });
}

export function apply(ctx, config = {}) {
  if (config.allowManage === false) {
    // 总开关关闭：只保留探测口（如实回报不可管理），不注册状态写入与工具。
    ctx.inject(['webServer'], (hostCtx) => {
      hostCtx.effect(() => {
        const dispose = hostCtx.webServer.register({
          kind: 'exact',
          path: '/plugins/dsh-launch-at-login/environment',
          handler: async (req, res) => {
            if (req.method !== 'GET') { res.writeHead(405, { allow: 'GET' }); return res.end(); }
            return sendJson(res, 200, {
              ok: true, environment: detectEnvironment(ctx), platform: process.platform,
              manageable: false, derivedExe: deriveExe(), valueName: VALUE_NAME,
            });
          },
        });
        return dispose;
      }, 'dsh-launch-at-login: probe (locked)');
    });
    return;
  }

  ctx.inject(['webServer'], (hostCtx) => {
    hostCtx.effect(() => {
      const registrations = [
        // 探测口（GET）：客户端启动时据此决定是否挂载入口。
        hostCtx.webServer.register({
          kind: 'exact',
          path: '/plugins/dsh-launch-at-login/environment',
          handler: async (req, res) => {
            if (req.method !== 'GET') { res.writeHead(405, { allow: 'GET' }); return res.end(); }
            const state = await inspectState();
            return sendJson(res, 200, {
              ok: true,
              environment: detectEnvironment(ctx),
              platform: process.platform,
              manageable: true,
              derivedExe: deriveExe(),
              valueName: VALUE_NAME,
              enabled: state.error ? undefined : state.enabled,
              target: state.error ? undefined : state.target,
              readError: state.error,
            });
          },
        }),
        // 状态与开关（GET 读 / POST ?enabled=1|0 或 JSON body {enabled}）
        hostCtx.webServer.register({
          kind: 'exact',
          path: '/plugins/dsh-launch-at-login/state',
          handler: async (req, res) => {
            const verdict = inspectRequest(req);
            if (!verdict.trusted) {
              return sendJson(res, 403, { ok: false, reason: 'untrusted', notes: verdict.notes });
            }
            if (req.method === 'GET') {
              const state = await inspectState();
              if (state.error) return sendJson(res, 500, { ok: false, reason: 'read-failed', error: state.error });
              return sendJson(res, 200, { ok: true, ...state });
            }
            if (req.method !== 'POST') { res.writeHead(405, { allow: 'GET, POST' }); return res.end(); }

            const url = new URL(req.url ?? '/', `http://${req.headers.host ?? '127.0.0.1'}`);
            let enabled;
            if (url.searchParams.has('enabled')) {
              enabled = url.searchParams.get('enabled') === '1' || url.searchParams.get('enabled') === 'true';
            } else {
              try { enabled = Boolean(JSON.parse(await readBody(req)).enabled); } catch { enabled = undefined; }
            }
            if (enabled === undefined) {
              return sendJson(res, 400, { ok: false, reason: 'missing-enabled' });
            }
            if (detectEnvironment(ctx) !== 'desktop') {
              return sendJson(res, 409, { ok: false, reason: 'non-desktop' });
            }
            if (!supportedPlatform()) {
              return sendJson(res, 409, { ok: false, reason: 'unsupported-platform' });
            }
            const result = enabled ? await enableAutostart() : await disableAutostart();
            if (!result.ok) return sendJson(res, 500, { ok: false, reason: result.reason });
            const state = await inspectState();
            return sendJson(res, 200, { ok: true, ...state });
          },
        }),
      ];
      return () => { registrations.forEach((d) => d()); };
    }, 'dsh-launch-at-login: routes');
  });

  // agent 工具：与 UI 共用同一批操作函数。
  ctx.inject(['tools'], (toolCtx) => {
    toolCtx.effect(() => {
      const tools = toolCtx.tools
        || (typeof toolCtx.get === 'function' ? toolCtx.get('tools') : undefined);
      if (!tools || typeof tools.register !== 'function') return () => {};
      const tool = createAutostartTool({
        environment: () => detectEnvironment(ctx),
        supportedPlatform: () => supportedPlatform(),
        inspect: inspectState,
        enable: enableAutostart,
        disable: disableAutostart,
      });
      return tools.register(tool);
    }, 'dsh-launch-at-login: agent tool');
  });
}

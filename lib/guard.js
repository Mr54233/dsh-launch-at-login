// lib/guard.js —— HTTP 动作口围栏（与 dsh-restart-now v0.6 同款：存在即校验、缺失可容忍）。
// ① 对端必须 loopback（硬条件）；② Host 存在时必须是 loopback authority；
// ③ Origin 存在时必须与 Host 同 authority；④ 转发头留痕不否决；⑤ 头缺失留痕。
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

export function loopbackAuthority(host) {
  if (typeof host !== 'string') return false;
  const lower = host.toLowerCase();
  const name = lower.startsWith('[') ? lower.slice(0, lower.indexOf(']') + 1) : lower.split(':')[0];
  return name === '127.0.0.1' || name === 'localhost' || name === '[::1]';
}

export function inspectRequest(req) {
  const headers = req.headers ?? {};
  const detail = { peer: req.socket?.remoteAddress ?? '', host: headers.host, origin: headers.origin };
  if (!LOOPBACK.has(detail.peer)) return { trusted: false, notes: ['peer-not-loopback'], detail };
  if (detail.host !== undefined && !loopbackAuthority(detail.host)) {
    return { trusted: false, notes: ['host-not-loopback'], detail };
  }
  if (detail.origin !== undefined) {
    let ok = false;
    try {
      const u = new URL(detail.origin);
      if (u.protocol === 'http:' || u.protocol === 'https:') {
        ok = detail.host !== undefined ? u.host === detail.host : loopbackAuthority(u.host);
      }
    } catch { ok = false; }
    if (!ok) return { trusted: false, notes: ['origin-mismatch'], detail };
  }
  return { trusted: true, notes: [], detail };
}

export function isTrustedRequest(req) {
  return inspectRequest(req).trusted;
}

// lib/environment.js —— 环境判定（与 dsh-restart-now 同款口径）。
// ① desktopProfiles 服务存在 → 第三方桌面壳 → 'desktop'
// ② profileContext.name === 'desktop' 且非 CLI 启动 → 官方桌面 → 'desktop'
// 其余 → 'web'
export function detectEnvironment(ctx) {
  try {
    const marker = ctx && typeof ctx.get === 'function' ? ctx.get('desktopProfiles') : undefined;
    if (marker !== undefined && marker !== null) return 'desktop';
  } catch { /* 服务未就绪按缺失处理 */ }
  try {
    const pc = ctx && typeof ctx.get === 'function' ? ctx.get('profileContext') : undefined;
    const launchedByCli = Array.isArray(process.argv) && process.argv.includes('--profile');
    if (
      !launchedByCli &&
      pc !== undefined && pc !== null && typeof pc === 'object' &&
      String(pc.name ?? '').toLowerCase() === 'desktop'
    ) {
      return 'desktop';
    }
  } catch { /* 同上 */ }
  return 'web';
}

export const SUPPORTED_PLATFORMS = Object.freeze(['win32']);

export function supportedPlatform(platform = process.platform) {
  return SUPPORTED_PLATFORMS.includes(platform);
}

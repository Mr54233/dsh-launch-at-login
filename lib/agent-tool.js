// lib/agent-tool.js —— autostart_manage 工具：与 UI 同一条链路（一个操作、两个调用者）。
// 参数 action: 'enable' | 'disable' | 'status'。

export function planAction(args) {
  if (!args || typeof args !== 'object' || Array.isArray(args)) return { error: 'invalid-input' };
  const input = args;
  const keys = Object.keys(input);
  if (keys.some((key) => key !== 'action')) return { error: 'unknown-parameter' };
  if (input.action === undefined) return { error: 'missing-action' };
  if (input.action !== 'enable' && input.action !== 'disable' && input.action !== 'status') {
    return { error: 'invalid-action' };
  }
  return { action: input.action };
}

export function createAutostartTool(hooks) {
  const h = hooks;
  return {
    name: 'autostart_manage',
    description:
      'Manage DeepSeek Harness Desktop launch-on-login (Windows only, current user). '
      + 'enable writes the HKCU Run registry entry pointing at the installed desktop executable; '
      + 'disable removes it; status reports whether it is set and the target path. '
      + 'No effect in web/CLI profiles or on non-Windows platforms.',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['enable', 'disable', 'status'],
          description: 'enable: launch at login; disable: do not launch at login; status: report current state.',
        },
      },
      required: ['action'],
      additionalProperties: false,
    },
    output: {
      schema: {
        type: 'object',
        properties: {
          ok: { type: 'boolean' },
          status: { type: 'string' },
          enabled: { type: 'boolean' },
          target: { type: 'string' },
          anomaly: { type: 'string' },
          reason: { type: 'string' },
        },
      },
      render: (args, value) => {
        const v = value && typeof value === 'object' ? value : {};
        if (v.ok === false) {
          return [{ type: 'text', text: `Autostart action failed: ${v.reason || 'unknown'}` }];
        }
        const state = v.enabled ? 'enabled' : 'disabled';
        return [{
          type: 'text',
          text: v.status === 'status'
            ? `Launch at login is ${state}${v.target ? ` (target: ${v.target})` : ''}.`
            : `Launch at login ${state}${v.target ? `, target: ${v.target}` : ''}.`,
        }];
      },
    },
    isConcurrencySafe: () => false,
    async execute(args) {
      const plan = planAction(args);
      if (plan.error) return { ok: false, status: 'rejected', reason: plan.error };
      if (!h.supportedPlatform()) return { ok: false, status: 'rejected', reason: 'unsupported-platform' };
      if (h.environment() !== 'desktop') return { ok: false, status: 'rejected', reason: 'non-desktop' };

      if (plan.action === 'status') {
        const state = await h.inspect();
        if (state.error) return { ok: false, status: 'failed', reason: state.error };
        return { ok: true, status: 'status', enabled: state.enabled, target: state.target ?? '', anomaly: state.issue || '' };
      }
      if (plan.action === 'enable') {
        const result = await h.enable();
        if (!result.ok) return { ok: false, status: 'failed', reason: result.reason };
        return { ok: true, status: 'enabled', enabled: true, target: result.target ?? '' };
      }
      const result = await h.disable();
      if (!result.ok) return { ok: false, status: 'failed', reason: result.reason };
      return { ok: true, status: 'disabled', enabled: false, target: '' };
    },
  };
}

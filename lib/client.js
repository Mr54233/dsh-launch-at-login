/* eslint-disable */
// lib/client.js —— 客户端半边：设置 → 通用里的一行开关 + 独立设置页。
// 开关 = 官方组件库本体：require('@deepseek-ai/dsh-client-ui-primitives').Switch
// （与官方设置页同一组件函数，样式/主题自动跟随官方，无任何自绘控件）。
// 页面结构（标题/分组/卡片/行）取官方 GeneralSection.module.css 数值，仅用 --dsw-* token。
window.__ModuleLoader__.load({
  id: 'dsh-launch-at-login',
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    var React = require('react');
    var h = React.createElement;

    var name = 'dsh-launch-at-login';
    var PROBE = '/plugins/dsh-launch-at-login/environment';
    var STATE = '/plugins/dsh-launch-at-login/state';
    var SUPPORTED_PLATFORMS = ['win32'];

    // —— 官方组件库（平台种子，loader 对每个插件可解析）——
    var UI = null;
    try { UI = require('@deepseek-ai/dsh-client-ui-primitives'); } catch (e) { UI = null; }
    var OfficialSwitch = UI && typeof UI.Switch === 'function' ? UI.Switch : null;

    // —— 文案 ——
    function normalizeLang(tag) {
      var s = String(tag || '').toLowerCase();
      if (!s) return null;
      if (s.indexOf('zh') === 0) return 'zh';
      if (s.indexOf('en') === 0) return 'en';
      return null;
    }
    function pickLang(doc, nav, localeId) {
      var fromService = normalizeLang(localeId);
      if (fromService) return fromService;
      var declared = '';
      try { declared = (doc && doc.documentElement && (doc.documentElement.getAttribute('lang') || '')) || ''; } catch (e) { void e; }
      var declaredLang = normalizeLang(declared);
      if (declaredLang) return declaredLang;
      var tags = [];
      try {
        if (nav && nav.languages && nav.languages.length) tags = [].slice.call(nav.languages);
        else if (nav && nav.language) tags = [nav.language];
      } catch (e) { void e; }
      for (var i = 0; i < tags.length; i += 1) {
        var hit = normalizeLang(tags[i]);
        if (hit) return hit;
      }
      return 'en';
    }
    var LANG = pickLang(typeof document === 'undefined' ? null : document,
      typeof navigator === 'undefined' ? null : navigator, null);
    var langSubs = [];
    function notifyLang() { langSubs.forEach(function (fn) { try { fn(); } catch (e) { void e; } }); }
    function setLang(id) {
      var next = normalizeLang(id);
      if (!next || next === LANG) return false;
      LANG = next; notifyLang(); return true;
    }
    function attachLocale(locale) {
      if (!locale) return function () {};
      var read = function () {
        try {
          var snap = typeof locale.getSnapshot === 'function' ? locale.getSnapshot() : null;
          return snap && snap.active ? snap.active : null;
        } catch (e) { void e; return null; }
      };
      setLang(read());
      try { if (typeof locale.subscribe === 'function') return locale.subscribe(function () { setLang(read()); }) || function () {}; } catch (e) { void e; }
      return function () {};
    }
    function useLang() {
      var force = React.useReducer(function (c) { return c + 1; }, 0)[1];
      React.useEffect(function () {
        var fn = function () { force(); };
        langSubs.push(fn);
        return function () {
          var i = langSubs.indexOf(fn);
          if (i >= 0) langSubs.splice(i, 1);
        };
      }, [force]);
      return LANG;
    }

    var STRINGS = {
      zh: {
        nav: '开机自启',
        sectionTitle: '开机自启',
        groupStartup: '启动',
        groupStatus: '状态',
        groupAbout: '说明',
        rowTitle: '开机自启',
        rowDescription: '为当前 Windows 用户设置登录启动项，不保证应用一定启动。',
        stateLabel: '当前状态',
        enabled: '已设置',
        disabled: '未设置',
        unknown: '未知（读取失败）',
        targetLabel: '启动目标',
        exeLabel: '应用路径',
        registryLabel: '注册表值',
        registryValuePrefix: 'HKCU Run → ',
        busy: '正在更新…',
        failed: '操作失败，请重试。',
        anomaly: '自启项异常，可修复为当前应用路径或关闭自启。',
        needsRepair: '需要修复',
        migrationFailed: '旧版迁移失败',
        conflictState: '存在受保护的冲突项',
        repair: '修复自启项',
        conflict: '检测到不属于本插件的冲突启动项，插件不会覆盖或删除该项。请检查注册表后再重试。',
        action: '开启后为当前用户设置登录启动项，关闭则移除。Windows 不保证一定启动应用。',
      },
      en: {
        nav: 'Launch at login',
        sectionTitle: 'Launch at login',
        groupStartup: 'Startup',
        groupStatus: 'Status',
        groupAbout: 'About',
        rowTitle: 'Launch at login',
        rowDescription: 'Configure a sign-in startup entry for the current Windows user; startup is not guaranteed.',
        stateLabel: 'Current state',
        enabled: 'Set up',
        disabled: 'Not set',
        unknown: 'Unknown (read failed)',
        targetLabel: 'Launch target',
        exeLabel: 'App path',
        registryLabel: 'Registry value',
        registryValuePrefix: 'HKCU Run → ',
        busy: 'Updating…',
        failed: 'Action failed. Please retry.',
        anomaly: 'The startup entry is abnormal. Repair it to the current app path or turn it off.',
        needsRepair: 'Needs repair',
        migrationFailed: 'Legacy migration failed',
        conflictState: 'Protected conflict present',
        repair: 'Repair startup entry',
        conflict: 'A conflicting entry is not owned by this plugin and will not be overwritten or deleted. Check the registry before retrying.',
        action: 'Enabling configures a sign-in entry for the current user; disabling removes it. Windows does not guarantee the app will start.',
      },
    };
    function t(key) { return (STRINGS[LANG] && STRINGS[LANG][key]) || STRINGS.en[key] || key; }
    function navLabel() { return t('nav'); }

    // —— 布局样式（GeneralSection / DeveloperToolsRow 官方数值；交互控件由官方 Switch 自带）——
    var STYLE_TEXT = [
      '.dslt-section { display: flex; flex-direction: column; gap: 28px; width: 100%; min-width: 0; padding: 8px 0; color: var(--dsw-alias-label-primary); }',
      '.dslt-title { margin: 0 0 -4px; font-size: 18px; line-height: 28px; font-weight: 500; }',
      '.dslt-group { display: flex; flex-direction: column; gap: 10px; min-width: 0; }',
      '.dslt-group-title { margin: 0; font-size: 13px; line-height: 22px; font-weight: 500; color: var(--dsw-alias-label-primary); }',
      '.dslt-card { min-width: 0; padding: 0 16px; border: 0.5px solid var(--dsw-alias-settings-card-stroke); border-radius: var(--dsw-radius-xl); background: var(--dsw-alias-settings-card-fill); }',
      '.dslt-row { display: flex; align-items: center; justify-content: space-between; gap: 24px; padding: 16px 0; border-bottom: 0.5px solid var(--dsw-alias-border-l2); }',
      '.dslt-row:last-child { border-bottom: none; }',
      '.dslt-row-title { font-size: 14px; line-height: 20px; }',
      '.dslt-row-desc { margin-top: 4px; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px; }',
      '.dslt-kv { display: flex; justify-content: space-between; gap: 16px; padding: 12px 0; font-size: 13px; line-height: 20px; border-bottom: 0.5px solid var(--dsw-alias-border-l2); }',
      '.dslt-kv:last-child { border-bottom: none; }',
      '.dslt-k { color: var(--dsw-alias-label-secondary); flex: 0 0 auto; }',
      '.dslt-v { text-align: right; word-break: break-all; }',
      '.dslt-hint { padding: 12px 0; color: var(--dsw-alias-label-secondary); font-size: 13px; line-height: 20px; }',
      '.dslt-alert { margin-top: 4px; color: var(--dsw-alias-state-error-primary, #d5484f); font-size: 12px; line-height: 18px; }',
    ].join('\n');

    // —— 数据源 ——
    var live = null;
    var liveSubs = [];
    function notifyLive() { liveSubs.forEach(function (fn) { try { fn(); } catch (e) { void e; } }); }
    function refreshLive() {
      return fetch(PROBE, { credentials: 'same-origin' })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) {
          if (j && j.ok) { live = j; notifyLive(); }
          return j;
        })
        .catch(function () { return null; });
    }
    function useLive() {
      var force = React.useReducer(function (c) { return c + 1; }, 0)[1];
      React.useEffect(function () {
        var fn = function () { force(); };
        liveSubs.push(fn);
        if (!live) refreshLive();
        return function () {
          var i = liveSubs.indexOf(fn);
          if (i >= 0) liveSubs.splice(i, 1);
        };
      }, [force]);
      return live;
    }
    function setStateEnabled(enabled) {
      return fetch(STATE + (enabled ? '?enabled=1' : '?enabled=0'), {
        credentials: 'same-origin', method: 'POST',
      })
        .then(function (r) { return r.json(); })
        .then(function (j) { return refreshLive().then(function () { return j; }); });
    }

    function isConflict(j) { return !!j && (j.anomaly === 'conflict' || j.anomaly === 'legacy-conflict'); }
    function anomalyStatus(j) {
      if (!j || !j.anomaly || j.anomaly === 'read-failed') return null;
      if (isConflict(j)) return t('conflictState');
      if (j.anomaly === 'legacy-migration-failed') return t('migrationFailed');
      return t('needsRepair');
    }
    function derive(j, pending) {
      var unknown = !!(j && j.enabled === undefined);
      var checked = pending !== null && pending !== undefined ? !!pending : !!(j && j.enabled === true);
      return { ready: !!j && !unknown, unknown: unknown, checked: checked };
    }
    function useToggle() {
      var pendingState = React.useState(null);
      var pending = pendingState[0], setPending = pendingState[1];
      var failState = React.useState(false);
      var failed = failState[0], setFailed = failState[1];
      var busy = pending !== null && pending !== undefined;
      var onChange = function (next, ready) {
        if (!ready || busy) return;
        setFailed(false);
        setPending(next);
        setStateEnabled(next)
          .then(function (r) { if (!r || r.ok === false) setFailed(true); })
          .catch(function () { setFailed(true); })
          .finally(function () { setPending(null); });
      };
      return { pending: pending, busy: busy, failed: failed, onChange: onChange };
    }
    function registryText(j) {
      return t('registryValuePrefix') + ((j && j.valueName) || 'DSH.LaunchAtLogin');
    }
    function hintFor(j, d) {
      if (!j) return t('rowDescription');
      if (d.unknown) return t('unknown');
      return t('rowDescription');
    }

    // —— 开关渲染：只用官方组件本体 ——
    function SwitchControl(props) {
      if (OfficialSwitch) return h(OfficialSwitch, props);
      console.error('[dsh-launch-at-login] official Switch unavailable');
      return null;
    }

    // —— 组件：设置 → 通用 的一行 ——
    function makeRow() {
      return function SettingsRow() {
        useLang();
        var j = useLive();
        var tg = useToggle();
        var d = derive(j, tg.pending);
        var hint = hintFor(j, d);
        return h(React.Fragment, null, h('style', null, STYLE_TEXT), h('div', { className: 'dslt-row' },
          h('div', null,
            h('div', { className: 'dslt-row-title' }, t('rowTitle')),
            h('div', { className: 'dslt-row-desc' }, hint),
            j && j.anomaly && j.anomaly !== 'read-failed' ? h('div', { className: 'dslt-alert', role: 'alert' }, anomalyStatus(j) + ' — ' + (isConflict(j) ? t('conflict') : (j.anomaly === 'legacy-migration-failed' ? t('failed') : t('anomaly'))), !isConflict(j) ? h('button', { type: 'button', disabled: tg.busy, onClick: function () { tg.onChange(true, true); } }, t('repair')) : null) : null,
            tg.failed ? h('div', { className: 'dslt-alert', role: 'alert' }, t('failed')) : null),
          h(SwitchControl, {
            checked: d.checked, disabled: tg.busy || !d.ready || isConflict(j), label: t('rowTitle'),
            title: d.unknown ? hint : undefined,
            onChange: function (next) { tg.onChange(next, d.ready); },
          })));
      };
    }
    var rowComponent = makeRow();

    // —— 组件：独立设置页 ——
    function SettingsSection() {
      useLang();
      var j = useLive();
      var tg = useToggle();
      var d = derive(j, tg.pending);
      var hint = hintFor(j, d);
      var stateText = !j ? t('busy') : d.unknown ? t('unknown') : (anomalyStatus(j) || (d.checked ? t('enabled') : t('disabled')));
      var startupId = React.useId();
      var statusId = React.useId();
      var aboutId = React.useId();
      return h(React.Fragment, null, h('style', null, STYLE_TEXT), h('div', { className: 'dslt-section' },
        h('h2', { className: 'dslt-title' }, t('sectionTitle')),

        h('section', { className: 'dslt-group', 'aria-labelledby': startupId },
          h('h3', { id: startupId, className: 'dslt-group-title' }, t('groupStartup')),
          h('div', { className: 'dslt-card' },
            h('div', { className: 'dslt-row' },
              h('div', null,
                h('div', { className: 'dslt-row-title' }, t('rowTitle')),
                h('div', { className: 'dslt-row-desc' }, hint),
                tg.failed ? h('div', { className: 'dslt-alert', role: 'alert' }, t('failed')) : null),
              h(SwitchControl, {
                checked: d.checked, disabled: tg.busy || !d.ready || (isConflict(j) && !d.checked), label: t('rowTitle'),
                title: d.unknown ? hint : undefined,
                onChange: function (next) { tg.onChange(next, d.ready); },
              })))),

        h('section', { className: 'dslt-group', 'aria-labelledby': statusId },
          h('h3', { id: statusId, className: 'dslt-group-title' }, t('groupStatus')),
          h('div', { className: 'dslt-card' },
            h('div', { className: 'dslt-kv' },
              h('span', { className: 'dslt-k' }, t('stateLabel')),
              h('span', { className: 'dslt-v' }, tg.busy ? t('busy') : stateText)),
            j && j.target ? h('div', { className: 'dslt-kv' },
              h('span', { className: 'dslt-k' }, t('targetLabel')),
              h('span', { className: 'dslt-v' }, j.target)) : null,
            j && j.derivedExe ? h('div', { className: 'dslt-kv' },
              h('span', { className: 'dslt-k' }, t('exeLabel')),
              h('span', { className: 'dslt-v' }, j.derivedExe)) : null,
            h('div', { className: 'dslt-kv' },
              h('span', { className: 'dslt-k' }, t('registryLabel')),
              h('span', { className: 'dslt-v' }, registryText(j))))),

        j && j.anomaly && j.anomaly !== 'read-failed' ? h('div', { className: 'dslt-alert', role: 'alert' }, anomalyStatus(j) + ' — ' + (isConflict(j) ? t('conflict') : (j.anomaly === 'legacy-migration-failed' ? t('failed') : t('anomaly'))), !isConflict(j) ? h('button', { type: 'button', disabled: tg.busy, onClick: function () { tg.onChange(true, true); } }, t('repair')) : null) : null,
        j && j.readError ? h('div', { className: 'dslt-alert', role: 'alert' }, t('unknown') + ': ' + j.readError) : null,
        h('section', { className: 'dslt-group', 'aria-labelledby': aboutId },
          h('h3', { id: aboutId, className: 'dslt-group-title' }, t('groupAbout')),
          h('div', { className: 'dslt-card' },
            h('div', { className: 'dslt-hint' }, t('action'))))));
    }

    // —— 挂载 ——
    function mount(ctx) {
      var slots = ctx.get('slots');
      if (!slots || typeof slots.inject !== 'function') return;

      slots.inject('settings.general.item', function () {
        return slots.register(
          { name: 'settings.general.item', id: 'dsh-launch-at-login', order: 92 },
          rowComponent);
      });

      slots.inject('settings.section', function () {
        return slots.register(
          { name: 'settings.section', id: 'dsh-launch-at-login', order: 901, label: navLabel },
          SettingsSection);
      });
    }

    exports.name = name;
    exports.inject = ['slots'];
    exports.apply = function (ctx) {
      if (!OfficialSwitch) {
        console.error('[dsh-launch-at-login] official Switch unavailable — settings UI not mounted');
        return;
      }
      try {
        if (ctx && typeof ctx.inject === 'function') {
          ctx.inject(['locale'], function (sub) {
            var svc = (sub && sub.locale) || (sub && typeof sub.get === 'function' ? sub.get('locale') : null);
            if (typeof sub.effect === 'function') sub.effect(function () { return attachLocale(svc); }, 'dsh-launch-at-login: locale');
          });
        }
      } catch (e) { void e; }
      var alive = true;
      try {
        if (ctx && typeof ctx.effect === 'function') ctx.effect(function () { return function () { alive = false; }; }, 'dsh-launch-at-login: probe lifecycle');
      } catch (e) { void e; }
      fetch(PROBE, { credentials: 'same-origin' })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) {
          if (alive && j && j.ok && j.environment === 'desktop' && (!j.platform || SUPPORTED_PLATFORMS.indexOf(j.platform) !== -1)) {
            live = j; notifyLive();
            mount(ctx);
          }
        })
        .catch(function () { /* 探测失败 = 不挂载，零副作用 */ });
    };

    return module.exports;
  },
});

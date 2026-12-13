/*!
 * @local/dsh-node-switcher — Remote Web/PWA node switcher pill.
 * Only activates when accessed via a non-loopback hostname.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-node-switcher',
  factory() {
    function escapeRegExp(str) {
      return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }

    function readCookie(name) {
      const re = new RegExp('(?:^|;\\s*)' + escapeRegExp(name) + '=([^;]+)');
      const m = document.cookie.match(re);
      return m ? decodeURIComponent(m[1]) : '';
    }

    function resolveLabel(cfg) {
      const cookieName = typeof cfg.cookieName === 'string' && cfg.cookieName ? cfg.cookieName : 'dsh_node';
      const defaultLabel = typeof cfg.defaultLabel === 'string' && cfg.defaultLabel ? cfg.defaultLabel : 'Nodes';
      const labels = cfg.labels && typeof cfg.labels === 'object' ? cfg.labels : null;
      const id = readCookie(cookieName);
      if (!id) return defaultLabel;
      if (labels && typeof labels[id] === 'string' && labels[id]) return labels[id];
      return id.toUpperCase();
    }

    function applyTheme(btn) {
      const dark =
        document.body.hasAttribute('data-ds-dark-theme') ||
        document.documentElement.classList.contains('dark') ||
        document.documentElement.getAttribute('data-theme') === 'dark';
      if (dark) {
        btn.style.background = '#20242c';
        btn.style.color = '#e5e7eb';
        btn.style.border = '1px solid rgba(255,255,255,0.14)';
      } else {
        btn.style.background = '#ffffff';
        btn.style.color = '#1f2328';
        btn.style.border = '1px solid rgba(0,0,0,0.12)';
      }
    }

    function apply(ctx, rawConfig) {
      const h = window.location.hostname;
      if (h === '127.0.0.1' || h === 'localhost' || h === '::1') return;

      const cfg = rawConfig && typeof rawConfig === 'object' ? rawConfig : {};
      const switchPath = typeof cfg.switchPath === 'string' && cfg.switchPath ? cfg.switchPath : '/__nodes';
      const topOffset =
        typeof cfg.standaloneTopOffset === 'number' && cfg.standaloneTopOffset >= 0
          ? cfg.standaloneTopOffset
          : 14;

      ctx.effect(() => {
        const isStandalone =
          window.navigator.standalone === true ||
          window.matchMedia('(display-mode: standalone)').matches;

        const styleEl = document.createElement('style');
        if (isStandalone && topOffset > 0) {
          styleEl.textContent =
            `#root { padding-top: ${topOffset}px !important; box-sizing: border-box !important; }`;
          document.head.appendChild(styleEl);
        }

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.setAttribute('aria-label', 'Switch remote node');
        btn.textContent = '⇄ ' + resolveLabel(cfg);
        Object.assign(btn.style, {
          position: 'fixed',
          top: isStandalone
            ? `calc(${14 + topOffset}px + env(safe-area-inset-top))`
            : 'calc(14px + env(safe-area-inset-top))',
          right: '14px',
          zIndex: '99999',
          height: '28px',
          padding: '0 10px',
          borderRadius: '999px',
          boxShadow: 'none',
          fontSize: '12px',
          fontWeight: '600',
          fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif',
          lineHeight: '26px',
          cursor: 'pointer',
          transform: 'translateZ(0)',
          WebkitFontSmoothing: 'antialiased',
        });
        applyTheme(btn);

        const onTheme = () => applyTheme(btn);
        const mo = new MutationObserver(onTheme);
        mo.observe(document.body, { attributes: true, attributeFilter: ['data-ds-dark-theme', 'class'] });
        mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-theme'] });

        btn.addEventListener('click', () => {
          window.location.assign(switchPath);
        });
        document.body.appendChild(btn);
        return () => {
          mo.disconnect();
          btn.remove();
          styleEl.remove();
        };
      }, 'dsh-node-switcher: pill');
    }

    return { apply };
  },
});

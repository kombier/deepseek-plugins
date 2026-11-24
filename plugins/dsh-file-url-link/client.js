/*!
 * @local/dsh-file-url-link — Client entry (DSH lazy-CJS factory format).
 *
 * Bridges `file://` Markdown anchors rendered in DSH chat to DSH's native
 * right-sidebar Document Preview, Finder/Explorer reveal (for directories),
 * and native `file` / `directory` right-click context menus. Also swaps the
 * misleading external-URL globe glyph for the matching DSH local file icon
 * purely via CSS masks + `data-*` attributes without mutating React child nodes.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-file-url-link',
  factory() {
    const ATTR_KIND = 'data-dsh-file-kind';
    const ATTR_AUTO_TITLE = 'data-dsh-file-auto-title';
    const ATTR_DIR = 'data-dsh-file-dir';
    const ATTR_PROBED = 'data-dsh-file-probed';

    const DOC_EXTS = new Set([
      'md', 'markdown', 'mdx', 'txt', 'rst', 'adoc', 'log',
      'pdf', 'doc', 'docx', 'xls', 'xlsx', 'csv', 'tsv', 'ppt', 'pptx', 'rtf',
    ]);
    const CODE_EXTS = new Set([
      'js', 'mjs', 'cjs', 'ts', 'mts', 'cts', 'jsx', 'tsx',
      'py', 'pyi', 'java', 'kt', 'kts', 'scala', 'go', 'rs',
      'c', 'h', 'cc', 'cpp', 'cxx', 'hpp', 'cs', 'swift', 'm', 'mm',
      'rb', 'php', 'lua', 'pl', 'r', 'dart', 'zig', 'sol',
      'sh', 'bash', 'zsh', 'fish', 'ps1', 'bat', 'cmd',
      'sql', 'graphql', 'gql', 'proto',
      'html', 'htm', 'css', 'scss', 'sass', 'less', 'vue', 'svelte', 'astro',
      'json', 'jsonc', 'json5', 'yaml', 'yml', 'toml', 'xml', 'ini', 'conf', 'cfg', 'env', 'properties',
      'gradle', 'cmake', 'mk',
    ]);
    const CODE_NAMES = new Set([
      'makefile', 'dockerfile', 'jenkinsfile', 'procfile',
      '.gitignore', '.gitattributes', '.editorconfig', '.npmrc', '.nvmrc',
    ]);
    const IMAGE_EXTS = new Set([
      'png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'bmp', 'ico', 'avif', 'tif', 'tiff', 'heic',
    ]);

    function svgMask(paths) {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="none" stroke="black" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
      return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
    }

    // Exact 16x16 paths aligned with DSH's built-in Markdown link icons.
    const ICON_MASKS = {
      folder: svgMask(
        '<path d="M1.50439 3.11059C1.50439 2.55831 1.95211 2.1106 2.50439 2.1106H5.43389C5.67773 2.1106 5.91318 2.19969 6.09593 2.36113L7.71649 3.79265C7.89924 3.95409 8.1347 4.04319 8.3785 4.04319H13.4958C14.0481 4.04319 14.4958 4.4909 14.4958 5.04319V12.8894C14.4958 13.4417 14.0481 13.8894 13.4958 13.8894H2.50439C1.95211 13.8894 1.50439 13.4417 1.50439 12.8894V3.11059Z"/><path d="M3.63501 7.66614H12.3647"/>',
      ),
      document: svgMask(
        '<path d="M3.51919 14.5069H12.4807C13.0679 14.5069 13.5438 14.031 13.5438 13.4438V5.97499C13.5438 5.68818 13.428 5.41352 13.2226 5.21341L9.71251 1.79459C9.51402 1.60124 9.24781 1.49304 8.97075 1.49304H3.51919C2.93204 1.49304 2.45605 1.96902 2.45605 2.55618V13.4438C2.45605 14.031 2.93203 14.5069 3.51919 14.5069Z"/><path d="M8.90454 1.6095V4.87091C8.90454 5.45806 9.38051 5.93405 9.96768 5.93405H13.4953"/><path d="M4.31152 8.7561H7.83046"/><path d="M4.31152 11.3651H9.36598"/>',
      ),
      code: svgMask(
        '<path d="M4.67398 4.25061L1.36094 7.86484C1.29085 7.9413 1.29085 8.05866 1.36094 8.13513L4.67398 11.7494"/><path d="M11.3262 4.25061L14.6392 7.86484C14.7093 7.9413 14.7093 8.05866 14.6392 8.13513L11.3262 11.7494"/><path d="M9.56222 3.62573L6.43774 12.3743"/>',
      ),
      image: svgMask(
        '<path d="M12.4326 2.38086H3.56763C2.46306 2.38086 1.56763 3.27629 1.56763 4.38086V11.6192C1.56763 12.7237 2.46306 13.6192 3.56763 13.6192H12.4326C13.5372 13.6192 14.4326 12.7237 14.4326 11.6192V4.38086C14.4326 3.27629 13.5372 2.38086 12.4326 2.38086Z"/><path d="M10.536 7.03286C11.1948 7.03286 11.7288 6.49884 11.7288 5.8401C11.7288 5.18136 11.1948 4.64734 10.536 4.64734C9.87728 4.64734 9.34326 5.18136 9.34326 5.8401C9.34326 6.49884 9.87728 7.03286 10.536 7.03286Z"/><path d="M1.5979 9.28409L4.17738 7.37514C4.57462 7.08117 5.12701 7.12145 5.47741 7.46992L8.3322 10.309C8.6572 10.6323 9.1605 10.6931 9.5532 10.4566L10.8859 9.65399C11.2531 9.43289 11.7205 9.47039 12.0477 9.74729L14.2823 11.6379"/>',
      ),
      other: svgMask(
        '<path d="M3.75275 14.271H12.2473C12.7749 14.271 13.2027 13.8433 13.2027 13.3156V5.91732C13.2027 5.65958 13.0985 5.41276 12.9139 5.23293L9.59477 2.00011C9.4164 1.82636 9.17717 1.72913 8.9282 1.72913H3.75275C3.22511 1.72913 2.79736 2.15686 2.79736 2.68451V13.3156C2.79736 13.8433 3.22511 14.271 3.75275 14.271Z"/><path d="M8.84888 1.83838V4.94133C8.84888 5.46896 9.2766 5.89671 9.80426 5.89671H13.157"/>',
      ),
    };

    const CSS = [
      `a[${ATTR_KIND}]{cursor:pointer;}`,
      `a[${ATTR_KIND}]:has(> svg:first-child) > svg:first-child{display:none!important;}`,
      `a[${ATTR_KIND}]:has(> svg:first-child)::before{content:"";display:inline-block;width:1.1em;height:1.1em;vertical-align:-0.25em;margin-right:5px;background-color:currentColor;-webkit-mask-size:contain;mask-size:contain;-webkit-mask-repeat:no-repeat;mask-repeat:no-repeat;-webkit-mask-position:center;mask-position:center;}`,
      ...Object.entries(ICON_MASKS).map(
        ([kind, mask]) => `a[${ATTR_KIND}="${kind}"]:has(> svg:first-child)::before{-webkit-mask-image:${mask};mask-image:${mask};}`,
      ),
    ].join('\n');

    /**
     * Parse a `file://` URL into a native host path, optional 1-based line number,
     * and directory hint without touching the filesystem.
     */
    function parseFileHref(rawHref) {
      if (typeof rawHref !== 'string') return null;
      const trimmed = rawHref.trim();
      if (!/^file:/i.test(trimmed)) return null;
      let url;
      try {
        url = new URL(trimmed);
      } catch {
        return null;
      }
      if (url.protocol !== 'file:') return null;

      let decoded;
      try {
        decoded = decodeURIComponent(url.pathname);
      } catch {
        return null;
      }
      if (!decoded || /[\u0000-\u001f\u007f]/.test(decoded)) return null;

      const host = url.hostname.toLowerCase();
      if (host === '~') {
        decoded = `~${decoded.startsWith('/') ? '' : '/'}${decoded}`;
      } else if (host && host !== 'localhost') {
        // UNC share: file://server/share/path -> //server/share/path
        decoded = `//${url.hostname}${decoded.startsWith('/') ? '' : '/'}${decoded}`;
      } else if (/^\/~(?=\/|$)/.test(decoded)) {
        decoded = decoded.slice(1);
      } else if (/^\/[A-Za-z]:\//.test(decoded)) {
        // Windows drive: /C:/Users/... -> C:/Users/...
        decoded = decoded.slice(1);
      }

      let line;
      if (url.hash) {
        const hashMatch = /^#L?(\d+)(?:-L?(\d+))?$/i.exec(url.hash);
        if (hashMatch) {
          const start = Number(hashMatch[1]);
          const end = hashMatch[2] === undefined ? start : Number(hashMatch[2]);
          if (Number.isSafeInteger(start) && Number.isSafeInteger(end) && start >= 1 && end >= start) {
            line = start;
          }
        }
      } else {
        const suffixMatch = /:(\d+)(?::\d+|-(\d+))?$/.exec(decoded);
        if (suffixMatch) {
          const candidate = decoded.slice(0, -suffixMatch[0].length);
          if (candidate && !/^[A-Za-z]$/.test(candidate)) {
            decoded = candidate;
            const start = Number(suffixMatch[1]);
            const end = suffixMatch[2] === undefined ? start : Number(suffixMatch[2]);
            if (Number.isSafeInteger(start) && Number.isSafeInteger(end) && start >= 1 && end >= start) {
              line = start;
            }
          }
        }
      }

      const directoryHint = decoded.length > 1 && decoded.endsWith('/') && !/^[A-Za-z]:\/$/.test(decoded);
      const normalizedPath = directoryHint ? decoded.replace(/\/+$/, '') : decoded;
      return {
        path: normalizedPath,
        line,
        directoryHint,
        displayTitle: line === undefined ? normalizedPath : `${normalizedPath}:${line}`,
      };
    }

    function classifyKind(parsed) {
      if (parsed.directoryHint) return 'folder';
      const base = parsed.path.slice(Math.max(parsed.path.lastIndexOf('/'), parsed.path.lastIndexOf('\\')) + 1).toLowerCase();
      if (!base) return 'other';
      if (CODE_NAMES.has(base) || base.startsWith('.env.')) return 'code';
      const dot = base.lastIndexOf('.');
      if (dot <= 0 || dot === base.length - 1) return 'other';
      const ext = base.slice(dot + 1);
      if (DOC_EXTS.has(ext)) return 'document';
      if (CODE_EXTS.has(ext)) return 'code';
      if (IMAGE_EXTS.has(ext)) return 'image';
      return 'other';
    }

    function encodeSegment(segment) {
      return encodeURIComponent(segment).replace(/%3A/gi, ':');
    }

    function sessionFileAddress(sessionId, path) {
      const normalized = path.replace(/\\/g, '/').replace(/^(?:\.\/)+/, '');
      const encoded = normalized.split('/').map(encodeSegment).join('/');
      return `dsh-resource://file/session/${encodeSegment(sessionId)}/${encoded}`;
    }

    function isAbsolutePath(path) {
      return path.startsWith('/') || /^[A-Za-z]:[/\\]/.test(path) || path.startsWith('//') || path.startsWith('\\\\');
    }

    /** Matches `@deepseek-ai/dsh-util-workspace-path` `fileAddressFor`. */
    function fileAddressFor(sessionId, cwd, path) {
      const normalized = path.replace(/\\/g, '/');
      if (!isAbsolutePath(normalized)) return sessionFileAddress(sessionId, normalized);
      const root = cwd ? cwd.replace(/\\/g, '/').replace(/\/+$/, '') : '';
      if (root && normalized === root) return sessionFileAddress(sessionId, '');
      if (root && normalized.startsWith(`${root}/`)) return sessionFileAddress(sessionId, normalized.slice(root.length + 1));
      return sessionFileAddress(sessionId, normalized);
    }

    function expandHomePath(ctx, path) {
      if (path !== '~' && !path.startsWith('~/')) return path;
      let home;
      try {
        home = ctx.remote?.$host?.home;
      } catch {
        home = undefined;
      }
      if (!home || typeof home !== 'string') return path;
      const base = home.replace(/\/+$/, '');
      return path === '~' ? base : `${base}${path.slice(1)}`;
    }

    function getRemoteSession(ctx) {
      try {
        return ctx.remote?.session ?? ctx.get?.('remote.session');
      } catch {
        return ctx.get?.('remote.session');
      }
    }

    function getRemoteWorkspaceFiles(ctx) {
      try {
        return ctx.remote?.workspaceFiles ?? ctx.get?.('remote.workspaceFiles');
      } catch {
        return ctx.get?.('remote.workspaceFiles');
      }
    }

    function resolveSessionContext(ctx) {
      let byId = {};
      let sessionId;
      try {
        byId = ctx.sessions?.list?.getSnapshot?.()?.byId || {};
      } catch {
        byId = {};
      }
      try {
        sessionId = ctx.sidebarRight?.mounted?.getSnapshot?.();
      } catch {
        sessionId = undefined;
      }
      if (!sessionId || !byId[sessionId]) {
        const mainRow = Object.values(byId).find((row) => row && (row.retainedBy?.mainView ?? 0) > 0);
        sessionId = mainRow?.sessionId || mainRow?.id || sessionId || Object.keys(byId)[0];
      }
      const cwd = sessionId ? byId[sessionId]?.cwd : undefined;
      return { sessionId, cwd };
    }

    /**
     * Reveal a path in Finder/Explorer without launching OS executables.
     * Single-click in chat stays strictly non-executing (matching native DSH `openFile`).
     */
    async function revealOnHost(ctx, path) {
      const api = getRemoteSession(ctx);
      if (!api || typeof api.openWorkspacePath !== 'function') return false;
      try {
        const res = await api.openWorkspacePath({ path, action: 'reveal' });
        return Boolean(res && res.ok);
      } catch {
        return false;
      }
    }

    const probePromises = new WeakMap();

    function hasLikelyExtension(filePath) {
      const base = filePath.slice(Math.max(filePath.lastIndexOf('/'), filePath.lastIndexOf('\\')) + 1);
      if (!base || CODE_NAMES.has(base.toLowerCase())) return true;
      const dot = base.lastIndexOf('.');
      return dot > 0 && dot < base.length - 1;
    }

    function isMarkedDir(anchor, path) {
      return anchor instanceof Element && anchor.getAttribute(ATTR_DIR) === path;
    }

    function probeDirectoryIfNeeded(ctx, anchor, parsed) {
      if (!(anchor instanceof Element) || parsed.directoryHint) return Promise.resolve(Boolean(parsed.directoryHint));
      if (isMarkedDir(anchor, parsed.path)) return Promise.resolve(true);
      if (parsed.line !== undefined || hasLikelyExtension(parsed.path)) return Promise.resolve(false);
      if (anchor.getAttribute(ATTR_PROBED) === parsed.path) {
        return probePromises.get(anchor) || Promise.resolve(isMarkedDir(anchor, parsed.path));
      }
      const { sessionId } = resolveSessionContext(ctx);
      const wsFiles = getRemoteWorkspaceFiles(ctx);
      if (!sessionId || !wsFiles || typeof wsFiles.stat !== 'function') return Promise.resolve(false);

      const expectedPath = parsed.path;
      anchor.setAttribute(ATTR_PROBED, expectedPath);
      const targetPath = expandHomePath(ctx, expectedPath);
      const pending = Promise.resolve(wsFiles.stat(sessionId, targetPath)).then(async (firstResult) => {
        let statResult = firstResult;
        if (statResult && !statResult.ok && statResult.error?.code === 'workspace-file/not-found' && /%[0-9A-Fa-f]{2}/.test(targetPath)) {
          try {
            const onceMore = decodeURIComponent(targetPath);
            if (onceMore && onceMore !== targetPath) {
              const retry = await wsFiles.stat(sessionId, onceMore);
              if (retry) statResult = retry;
            }
          } catch {
            // Ignore malformed percent sequence.
          }
        }
        const isDir = Boolean(
          statResult && !statResult.ok
          && statResult.error?.code === 'workspace-file/not-regular-file'
          && statResult.error?.details?.kind === 'directory',
        );
        if (isDir && anchor.getAttribute(ATTR_PROBED) === expectedPath) {
          anchor.setAttribute(ATTR_DIR, expectedPath);
          anchor.setAttribute(ATTR_KIND, 'folder');
        }
        return isDir;
      }).catch(() => false).finally(() => {
        if (probePromises.get(anchor) === pending) probePromises.delete(anchor);
      });
      probePromises.set(anchor, pending);
      return pending;
    }

    async function handleOpenFileUrl(ctx, anchor, parsed, destination) {
      let targetPath = expandHomePath(ctx, parsed.path);
      if (parsed.directoryHint || isMarkedDir(anchor, parsed.path)) {
        await revealOnHost(ctx, targetPath);
        return;
      }

      const { sessionId, cwd } = resolveSessionContext(ctx);
      if (!sessionId || typeof ctx.sidebarRight?.openResource !== 'function') {
        await revealOnHost(ctx, targetPath);
        return;
      }

      // Check stat first when available so directory URLs written without a trailing slash
      // reveal cleanly in Finder/Explorer, and double-encoded paths recover automatically.
      const wsFiles = getRemoteWorkspaceFiles(ctx);
      if (wsFiles && typeof wsFiles.stat === 'function') {
        try {
          let statResult = await wsFiles.stat(sessionId, targetPath);
          if (statResult && !statResult.ok && statResult.error?.code === 'workspace-file/not-found' && /%[0-9A-Fa-f]{2}/.test(targetPath)) {
            try {
              const onceMore = decodeURIComponent(targetPath);
              if (onceMore && onceMore !== targetPath) {
                const retry = await wsFiles.stat(sessionId, onceMore);
                if (retry && (retry.ok || (retry.error?.code === 'workspace-file/not-regular-file' && retry.error?.details?.kind === 'directory'))) {
                  targetPath = onceMore;
                  statResult = retry;
                }
              }
            } catch {
              // Keep original targetPath on malformed percent sequence.
            }
          }
          if (statResult && !statResult.ok) {
            const err = statResult.error;
            if (err?.code === 'workspace-file/not-regular-file' && err?.details?.kind === 'directory') {
              if (anchor instanceof Element) {
                anchor.setAttribute(ATTR_DIR, parsed.path);
                anchor.setAttribute(ATTR_PROBED, parsed.path);
                anchor.setAttribute(ATTR_KIND, 'folder');
              }
              await revealOnHost(ctx, targetPath);
              return;
            }
            if (err?.code && !String(err.code).startsWith('workspace-file/')) {
              const revealed = await revealOnHost(ctx, targetPath);
              if (revealed) return;
            }
          }
        } catch {
          // Fall through to sidebarRight.openResource so DSH's native preview handles it.
        }
      }

      const address = fileAddressFor(sessionId, cwd, targetPath);
      const options = {};
      if (parsed.line !== undefined) options.params = { line: parsed.line };
      if (destination === 'float') options.destination = 'float';

      try {
        if (Object.keys(options).length > 0) ctx.sidebarRight.openResource(address, options);
        else ctx.sidebarRight.openResource(address);
      } catch {
        await revealOnHost(ctx, targetPath);
      }
    }

    function decorateAnchor(anchor) {
      if (!(anchor instanceof Element) || anchor.tagName !== 'A') return null;
      const parsed = parseFileHref(anchor.getAttribute('href'));
      if (!parsed) {
        if (anchor.hasAttribute(ATTR_KIND)) anchor.removeAttribute(ATTR_KIND);
        if (anchor.hasAttribute(ATTR_DIR)) anchor.removeAttribute(ATTR_DIR);
        if (anchor.hasAttribute(ATTR_PROBED)) anchor.removeAttribute(ATTR_PROBED);
        if (anchor.hasAttribute(ATTR_AUTO_TITLE)) {
          anchor.removeAttribute('title');
          anchor.removeAttribute(ATTR_AUTO_TITLE);
        }
        return null;
      }
      if (anchor.hasAttribute(ATTR_DIR) && anchor.getAttribute(ATTR_DIR) !== parsed.path) {
        anchor.removeAttribute(ATTR_DIR);
      }
      if (anchor.hasAttribute(ATTR_PROBED) && anchor.getAttribute(ATTR_PROBED) !== parsed.path) {
        anchor.removeAttribute(ATTR_PROBED);
        probePromises.delete(anchor);
      }
      const kind = isMarkedDir(anchor, parsed.path) ? 'folder' : classifyKind(parsed);
      if (anchor.getAttribute(ATTR_KIND) !== kind) {
        anchor.setAttribute(ATTR_KIND, kind);
      }
      if (!anchor.hasAttribute('title') || anchor.hasAttribute(ATTR_AUTO_TITLE)) {
        if (anchor.getAttribute('title') !== parsed.displayTitle) {
          anchor.setAttribute('title', parsed.displayTitle);
        }
        anchor.setAttribute(ATTR_AUTO_TITLE, '');
      }
      return parsed;
    }

    function scanSubtree(root) {
      if (!(root instanceof Element || root instanceof Document || root instanceof DocumentFragment)) return;
      if (root instanceof Element && root.tagName === 'A') decorateAnchor(root);
      const anchors = root.querySelectorAll?.('a[href]');
      if (!anchors) return;
      for (const anchor of anchors) {
        const href = anchor.getAttribute('href');
        if (href && (href.length >= 5 && (href[0] === 'f' || href[0] === 'F') || anchor.hasAttribute(ATTR_KIND))) {
          decorateAnchor(anchor);
        }
      }
    }

    function cleanupDecoratedAnchors() {
      for (const anchor of document.querySelectorAll(`a[${ATTR_KIND}], a[${ATTR_PROBED}]`)) {
        anchor.removeAttribute(ATTR_KIND);
        anchor.removeAttribute(ATTR_DIR);
        anchor.removeAttribute(ATTR_PROBED);
        probePromises.delete(anchor);
        if (anchor.hasAttribute(ATTR_AUTO_TITLE)) {
          anchor.removeAttribute('title');
          anchor.removeAttribute(ATTR_AUTO_TITLE);
        }
      }
    }

    function hasNonCollapsedSelectionIn(anchor) {
      const sel = window.getSelection?.();
      if (!sel || sel.isCollapsed) return false;
      try {
        return sel.containsNode(anchor, true);
      } catch {
        return false;
      }
    }

    function findFileAnchor(target) {
      const el = target instanceof Element ? target : target?.parentElement;
      if (!el) return null;
      const anchor = el.closest('a[href]');
      if (!anchor) return null;
      const parsed = decorateAnchor(anchor);
      return parsed ? { anchor, parsed } : null;
    }

    function apply(ctx) {
      ctx.effect(() => {
        const style = document.createElement('style');
        style.setAttribute('data-plugin', '@local/dsh-file-url-link');
        style.setAttribute('data-dsh-file-url-link', '');
        style.textContent = CSS;
        document.head.appendChild(style);
        return () => { style.remove(); };
      }, 'dsh-file-url-link: styles');

      ctx.effect(() => {
        scanSubtree(document);

        const observer = new MutationObserver((records) => {
          for (const record of records) {
            if (record.type === 'attributes') {
              decorateAnchor(record.target);
            } else {
              for (const node of record.addedNodes) {
                if (node.nodeType === 1) scanSubtree(node);
              }
            }
          }
        });
        if (document.body) {
          observer.observe(document.body, {
            subtree: true,
            childList: true,
            attributes: true,
            attributeFilter: ['href'],
          });
        }

        const onPointerOver = (event) => {
          const hit = findFileAnchor(event.target);
          if (!hit) return;
          void probeDirectoryIfNeeded(ctx, hit.anchor, hit.parsed);
        };

        const onClick = (event) => {
          if (event.defaultPrevented || event.button !== 0 || event.altKey || event.shiftKey) return;
          const hit = findFileAnchor(event.target);
          if (!hit) return;
          event.preventDefault();
          event.stopPropagation();
          if (event.detail > 0 && hasNonCollapsedSelectionIn(hit.anchor)) return;
          const destination = event.metaKey || event.ctrlKey ? 'float' : undefined;
          void handleOpenFileUrl(ctx, hit.anchor, hit.parsed, destination);
        };

        const onAuxClick = (event) => {
          if (event.defaultPrevented || event.button !== 1) return;
          const hit = findFileAnchor(event.target);
          if (!hit) return;
          event.preventDefault();
          event.stopPropagation();
          void handleOpenFileUrl(ctx, hit.anchor, hit.parsed, 'float');
        };

        const onContextMenu = (event) => {
          if (event.defaultPrevented) return;
          const hit = findFileAnchor(event.target);
          if (!hit) return;
          const { sessionId } = resolveSessionContext(ctx);
          if (!sessionId || typeof ctx.contextMenus?.open !== 'function') return;

          event.preventDefault();
          event.stopPropagation();
          if (hit.anchor instanceof HTMLElement) {
            hit.anchor.focus({ preventScroll: true });
          }
          const rect = event.clientX === 0 && event.clientY === 0
            ? hit.anchor.getBoundingClientRect()
            : null;
          const point = {
            x: rect ? rect.left : event.clientX,
            y: rect ? rect.bottom : event.clientY,
          };
          const targetPath = expandHomePath(ctx, hit.parsed.path);
          void probeDirectoryIfNeeded(ctx, hit.anchor, hit.parsed).then((probedDir) => {
            const isDir = hit.parsed.directoryHint || probedDir || isMarkedDir(hit.anchor, hit.parsed.path);
            const menuTarget = isDir
              ? { kind: 'directory', value: { sessionId, path: targetPath } }
              : {
                kind: 'file',
                value: {
                  sessionId,
                  path: targetPath,
                  ...(hit.parsed.line === undefined ? {} : { line: hit.parsed.line }),
                },
              };
            ctx.contextMenus.open(menuTarget, point);
          });
        };

        document.addEventListener('pointerover', onPointerOver, true);
        document.addEventListener('focusin', onPointerOver, true);
        document.addEventListener('click', onClick, true);
        document.addEventListener('auxclick', onAuxClick, true);
        document.addEventListener('contextmenu', onContextMenu, true);

        return () => {
          observer.disconnect();
          document.removeEventListener('pointerover', onPointerOver, true);
          document.removeEventListener('focusin', onPointerOver, true);
          document.removeEventListener('click', onClick, true);
          document.removeEventListener('auxclick', onAuxClick, true);
          document.removeEventListener('contextmenu', onContextMenu, true);
          cleanupDecoratedAnchors();
        };
      }, 'dsh-file-url-link: delegation');
    }

    return {
      inject: ['sessions', 'sidebarRight', 'contextMenus', 'remote', 'remote.session', 'remote.workspaceFiles'],
      apply,
    };
  },
});

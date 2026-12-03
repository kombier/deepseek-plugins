/*!
 * @local/dsh-session-executors — Client entry (DSH lazy-CJS factory format).
 *
 * - Communicates exclusively through DSH's authenticated & authorized Typert Gateway
 *   (`ctx.remote.$mount` -> `ctx.remote.sessionExecutors.*` unary + stream RPCs).
 * - Default OFF per session: leaves DSH's native composer and model picker untouched,
 *   showing only a compact "执行器" toggle pill in `conversation.input.right`.
 * - When turned ON for a session: takes over the composer via DSH's native
 *   `conversation.composer` chain slot (priority 0, below approval/question priority 1),
 *   replacing the native model picker seat with `[Executor] [Model]` selectors.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-session-executors',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useEffect, useRef, useState } = React;

    const REMOTE_NS = 'sessionExecutors';

    const STATUS_LABELS = {
      idle: '空闲',
      running: '运行中',
      completed: '已完成',
      failed: '失败',
      cancelled: '已取消',
    };

    function makeDescriptor(method, { stream = false } = {}) {
      const passthrough = { mode: 'strict', decode: (v) => v };
      return {
        id: `@local/dsh-session-executors#${REMOTE_NS}/${method}`,
        service: REMOTE_NS,
        namespace: REMOTE_NS,
        method,
        ...(stream ? { mode: 'stream' } : {}),
        invocation: { kind: 'direct' },
        parameters: [
          {
            name: 'request',
            wire: 'request',
            source: 'json',
            codec: passthrough,
          },
        ],
        cancellation: { parameter: 'signal' },
        result: passthrough,
      };
    }

    const REMOTE_CONTRIBUTION = {
      package: '@local/dsh-session-executors',
      descriptors: [
        makeDescriptor('models'),
        makeDescriptor('getSession'),
        makeDescriptor('setConfig'),
        makeDescriptor('send'),
        makeDescriptor('cancel'),
        makeDescriptor('resetNative'),
        makeDescriptor('events', { stream: true }),
      ],
    };

    const CSS = `
.dsh-se-toggle-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 28px;
  padding: 0 9px;
  border-radius: var(--dsw-radius-md, 8px);
  border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.24));
  background: transparent;
  color: var(--dsw-alias-label-secondary, #6b7280);
  font-size: 12px;
  line-height: 1;
  cursor: pointer;
  white-space: nowrap;
  transition: background 120ms ease, color 120ms ease, border-color 120ms ease;
}
.dsh-se-toggle-pill:hover:not(:disabled) {
  background: var(--dsw-alias-interactive-bg-hover, rgba(128, 128, 128, 0.1));
  color: var(--dsw-alias-label-primary, inherit);
}
.dsh-se-toggle-pill[data-active="true"] {
  border-color: var(--dsw-alias-state-business-primary, #4d6bfe);
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary, #4d6bfe) 12%, transparent);
  color: var(--dsw-alias-state-business-primary, #4d6bfe);
}
.dsh-se-toggle-pill:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.dsh-se-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
  flex: 0 0 auto;
}
.dsh-se-root {
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 100%;
  padding: 0 var(--dsh-composer-side-clearance, 32px) 6px;
  box-sizing: border-box;
}
.dsh-se-live {
  width: 100%;
  max-width: var(--dsh-composer-card-max-width, 760px);
  margin-bottom: 8px;
  padding: 10px 12px;
  border-radius: var(--dsw-radius-md, 10px);
  border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.22));
  background: var(--dsw-specific-input-major, rgba(128, 128, 128, 0.06));
  font-size: 12.5px;
  line-height: 1.5;
  box-sizing: border-box;
}
.dsh-se-live[data-kind="error"] {
  border-color: rgba(239, 68, 68, 0.45);
  background: rgba(239, 68, 68, 0.07);
}
.dsh-se-live[data-kind="warning"] {
  border-color: rgba(245, 158, 11, 0.45);
  background: rgba(245, 158, 11, 0.08);
}
.dsh-se-live-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  color: var(--dsw-alias-label-secondary, #6b7280);
  font-size: 12px;
}
.dsh-se-live-body {
  margin-top: 6px;
  max-height: 220px;
  overflow-y: auto;
  white-space: pre-wrap;
  word-break: break-word;
  color: var(--dsw-alias-label-primary, inherit);
}
.dsh-se-card {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
  max-width: var(--dsh-composer-card-max-width, 760px);
  padding: 10px 12px 8px;
  border-radius: var(--dsw-radius-panel, 16px);
  border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.24));
  background: var(--dsw-specific-input-major, transparent);
  box-shadow: var(--dsw-elevation-soft, 0 2px 10px rgba(0, 0, 0, 0.06));
}
.dsh-se-textarea {
  width: 100%;
  min-height: 44px;
  max-height: 220px;
  resize: none;
  border: 0;
  outline: none;
  background: transparent;
  color: var(--dsw-alias-label-primary, inherit);
  font: inherit;
  font-size: var(--dsh-content-font-size, 14px);
  line-height: 1.5;
  box-sizing: border-box;
}
.dsh-se-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.dsh-se-left,
.dsh-se-right {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.dsh-se-badge {
  font-size: 11px;
  padding: 2px 7px;
  border-radius: 999px;
  background: var(--dsw-alias-interactive-bg-hover, rgba(128, 128, 128, 0.12));
  color: var(--dsw-alias-label-secondary, #6b7280);
  white-space: nowrap;
}
.dsh-se-select {
  height: 28px;
  max-width: 210px;
  padding: 0 8px;
  border-radius: var(--dsw-radius-md, 8px);
  border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.24));
  background: var(--dsw-specific-input-major, transparent);
  color: var(--dsw-alias-label-primary, inherit);
  font-size: 12px;
  outline: none;
  cursor: pointer;
}
.dsh-se-select:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
.dsh-se-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 28px;
  padding: 0 8px;
  border-radius: var(--dsw-radius-md, 8px);
  border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.22));
  background: transparent;
  color: var(--dsw-alias-label-secondary, #6b7280);
  font-size: 12px;
  cursor: pointer;
}
.dsh-se-icon-btn:hover:not(:disabled) {
  background: var(--dsw-alias-interactive-bg-hover, rgba(128, 128, 128, 0.1));
  color: var(--dsw-alias-label-primary, inherit);
}
.dsh-se-icon-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.dsh-se-primary {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 30px;
  min-width: 30px;
  padding: 0 11px;
  border-radius: 999px;
  border: 0;
  background: var(--dsw-alias-state-business-primary, #4d6bfe);
  color: #ffffff;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
}
.dsh-se-primary[data-stop="true"] {
  background: #dc2626;
}
.dsh-se-primary:disabled {
  opacity: 0.42;
  cursor: not-allowed;
}
.dsh-se-meta {
  width: 100%;
  max-width: var(--dsh-composer-card-max-width, 760px);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding-top: 4px;
  font-size: 11px;
  color: var(--dsw-alias-label-secondary, #6b7280);
}
.dsh-se-link-btn {
  border: 0;
  background: transparent;
  color: var(--dsw-alias-state-business-primary, #4d6bfe);
  font-size: 11px;
  cursor: pointer;
  padding: 0;
  text-decoration: underline;
}
.dsh-se-link-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
`;

    function unwrapResult(res) {
      if (!res || res.ok !== true) {
        throw new Error(res?.error?.message || 'Remote RPC 调用失败');
      }
      return res.value;
    }

    function formatUsage(usage) {
      if (!usage || typeof usage !== 'object') return '';
      const parts = [];
      if (typeof usage.inputTokens === 'number') parts.push(`in ${usage.inputTokens}`);
      if (typeof usage.outputTokens === 'number') parts.push(`out ${usage.outputTokens}`);
      const cacheRead = usage.cacheReadTokens ?? usage.cachedInputTokens;
      if (typeof cacheRead === 'number' && cacheRead > 0) parts.push(`cache ${cacheRead}`);
      return parts.join(' · ');
    }

    function createClientStore(ctx, slots, mountPromise) {
      const listeners = new Set();
      const sessions = new Map();
      const streams = new Map(); // sessionId -> { abort, dispose }
      const takeovers = new Map(); // sessionId -> disposer
      let catalog = { loading: false, executors: {}, error: null, loadedOnce: false };
      let disposed = false;

      async function getNs() {
        await mountPromise;
        const ns = ctx.remote?.[REMOTE_NS];
        if (!ns) throw new Error('sessionExecutors Remote 服务尚未就绪');
        return ns;
      }

      function notify() {
        for (const fn of listeners) {
          try { fn(); } catch {}
        }
      }

      function getEntry(sessionId) {
        let entry = sessions.get(sessionId);
        if (!entry) {
          entry = {
            loaded: false,
            state: {
              executionMode: 'native',
              selectedExecutor: 'antigravity',
              selectedModel: null,
              executors: {
                antigravity: { nativeSessionId: null, confirmedThroughSeq: -1 },
                codex: { nativeSessionId: null, confirmedThroughSeq: -1 },
              },
            },
            run: { status: 'idle', text: '', toolStatus: null, error: null, warning: null, usage: null },
            uiError: null,
          };
          sessions.set(sessionId, entry);
        }
        return entry;
      }

      function syncTakeover(sessionId, executionMode, ComposerComponent) {
        const active = takeovers.get(sessionId);
        if (executionMode === 'external') {
          if (!active) {
            const dispose = slots.register(
              {
                name: 'conversation.composer',
                priority: 0,
                select: (owner) => (owner && owner.sessionId === sessionId ? sessionId : null),
                inject: () => ({ sessionId }),
              },
              ComposerComponent,
            );
            takeovers.set(sessionId, dispose);
          }
        } else if (active) {
          takeovers.delete(sessionId);
          try { active(); } catch {}
        }
      }

      function applySessionPayload(sessionId, payload, ComposerComponent) {
        const entry = getEntry(sessionId);
        entry.loaded = true;
        if (payload.state) entry.state = payload.state;
        if (payload.run) entry.run = payload.run;
        syncTakeover(sessionId, entry.state.executionMode, ComposerComponent);
        notify();
      }

      async function loadCatalog(refresh = false) {
        if (catalog.loading) return;
        if (!refresh && catalog.loadedOnce) return;
        catalog = { ...catalog, loading: true, error: null };
        notify();
        try {
          const ns = await getNs();
          const data = unwrapResult(await ns.models({ refresh }));
          catalog = {
            loading: false,
            loadedOnce: true,
            executors: data.executors || {},
            error: null,
          };
        } catch (err) {
          catalog = {
            ...catalog,
            loading: false,
            loadedOnce: true,
            error: err instanceof Error ? err.message : String(err),
          };
        }
        notify();
      }

      function ensureSubscribed(sessionId, ComposerComponent) {
        if (!sessionId || disposed) return;
        const entry = getEntry(sessionId);
        if (!entry.loaded) {
          getNs()
            .then((ns) => ns.getSession({ sessionId }))
            .then(unwrapResult)
            .then((payload) => {
              applySessionPayload(sessionId, payload, ComposerComponent);
              if (payload.state?.executionMode === 'external') {
                void loadCatalog(false);
              }
            })
            .catch(() => {});
        }
        if (!streams.has(sessionId)) {
          const abort = new AbortController();
          const subRecord = { abort, handle: null };
          streams.set(sessionId, subRecord);
          void (async () => {
            try {
              const ns = await getNs();
              if (abort.signal.aborted || disposed) return;
              const handle = ns.events({ sessionId }, abort.signal);
              subRecord.handle = handle;
              for await (const frame of handle) {
                if (abort.signal.aborted || disposed) break;
                if (!frame || typeof frame !== 'object') continue;
                if (frame.event === 'state' && frame.data) {
                  applySessionPayload(sessionId, frame.data, ComposerComponent);
                } else if (frame.event === 'delta' && frame.data) {
                  const target = getEntry(sessionId);
                  target.run = {
                    ...target.run,
                    status: 'running',
                    text: typeof frame.data.fullText === 'string'
                      ? frame.data.fullText
                      : `${target.run.text || ''}${frame.data.text || ''}`,
                  };
                  notify();
                } else if (frame.event === 'tool' && frame.data) {
                  const target = getEntry(sessionId);
                  target.run = { ...target.run, toolStatus: frame.data.toolStatus || null };
                  notify();
                }
              }
            } catch {
              // Stream ended or disconnected; cleanup removes map entry so next render can resubscribe.
            } finally {
              if (streams.get(sessionId) === subRecord) {
                streams.delete(sessionId);
              }
            }
          })();
        }
      }

      async function setConfig(sessionId, patch, ComposerComponent) {
        const entry = getEntry(sessionId);
        entry.uiError = null;
        notify();
        try {
          const ns = await getNs();
          const payload = unwrapResult(await ns.setConfig({ sessionId, ...patch }));
          applySessionPayload(sessionId, payload, ComposerComponent);
          if (payload.state?.executionMode === 'external') {
            await loadCatalog(false);
            const latest = getEntry(sessionId).state;
            const execCat = catalog.executors?.[latest.selectedExecutor];
            if (!latest.selectedModel && execCat && !execCat.error && execCat.models?.length > 0) {
              const p2 = unwrapResult(await ns.setConfig({
                sessionId,
                selectedExecutor: latest.selectedExecutor,
                selectedModel: execCat.models[0].id,
              }));
              applySessionPayload(sessionId, p2, ComposerComponent);
            }
          }
        } catch (err) {
          entry.uiError = err instanceof Error ? err.message : String(err);
          notify();
        }
      }

      async function send(sessionId, text, ComposerComponent) {
        const entry = getEntry(sessionId);
        entry.uiError = null;
        notify();
        try {
          const ns = await getNs();
          const payload = unwrapResult(await ns.send({ sessionId, text, attachments: [] }));
          applySessionPayload(sessionId, payload, ComposerComponent);
          return true;
        } catch (err) {
          entry.uiError = err instanceof Error ? err.message : String(err);
          notify();
          return false;
        }
      }

      async function cancel(sessionId, ComposerComponent) {
        const entry = getEntry(sessionId);
        entry.uiError = null;
        notify();
        try {
          const ns = await getNs();
          const payload = unwrapResult(await ns.cancel({ sessionId }));
          applySessionPayload(sessionId, payload, ComposerComponent);
        } catch (err) {
          entry.uiError = err instanceof Error ? err.message : String(err);
          notify();
        }
      }

      async function resetNative(sessionId, executorId, ComposerComponent) {
        const entry = getEntry(sessionId);
        entry.uiError = null;
        notify();
        try {
          const ns = await getNs();
          const payload = unwrapResult(await ns.resetNative({ sessionId, executorId }));
          applySessionPayload(sessionId, payload, ComposerComponent);
        } catch (err) {
          entry.uiError = err instanceof Error ? err.message : String(err);
          notify();
        }
      }

      function setUiError(sessionId, msg) {
        const entry = getEntry(sessionId);
        entry.uiError = msg;
        notify();
      }

      function subscribe(fn) {
        listeners.add(fn);
        return () => { listeners.delete(fn); };
      }

      function dispose() {
        disposed = true;
        for (const sub of streams.values()) {
          try { sub.abort.abort(); } catch {}
          try { sub.handle?.dispose?.(); } catch {}
        }
        streams.clear();
        for (const fn of takeovers.values()) {
          try { fn(); } catch {}
        }
        takeovers.clear();
        listeners.clear();
      }

      return {
        getEntry,
        getCatalog: () => catalog,
        loadCatalog,
        ensureSubscribed,
        setConfig,
        send,
        cancel,
        resetNative,
        setUiError,
        subscribe,
        dispose,
      };
    }

    function apply(ctx) {
      ctx.effect(() => {
        const style = document.createElement('style');
        style.setAttribute('data-plugin', '@local/dsh-session-executors');
        style.textContent = CSS;
        document.head.appendChild(style);
        return () => { style.remove(); };
      }, 'dsh-session-executors: styles');

      ctx.inject(['slots', 'remote'], (scope) => {
        const mountPromise = scope.remote.$mount(REMOTE_CONTRIBUTION);
        const store = createClientStore(scope, scope.slots, mountPromise);

        function useStoreTick() {
          const [, setTick] = useState(0);
          useEffect(() => store.subscribe(() => setTick((n) => n + 1)), []);
        }

        function ExternalComposer(props) {
          useStoreTick();
          const sessionId = props.sessionId || props.matched;
          const [draft, setDraft] = useState('');
          const textareaRef = useRef(null);

          useEffect(() => {
            if (!sessionId) return;
            store.ensureSubscribed(sessionId, ExternalComposer);
            void store.loadCatalog(false);
          }, [sessionId]);

          const entry = store.getEntry(sessionId);
          const { state, run, uiError } = entry;
          const catalog = store.getCatalog();
          const isRunning = run.status === 'running';

          const executorIds = ['antigravity', 'codex'];
          const currentExecutorId = state.selectedExecutor || 'antigravity';
          const currentExecCat = catalog.executors?.[currentExecutorId];
          const models = currentExecCat?.models || [];
          const catalogError = catalog.error || currentExecCat?.error || null;
          const currentModelValid = Boolean(state.selectedModel) && models.some((m) => m.id === state.selectedModel);
          const nativeInfo = state.executors?.[currentExecutorId] || { nativeSessionId: null, confirmedThroughSeq: -1 };

          const handleExecutorChange = async (ev) => {
            const nextExecutor = ev.target.value;
            const nextModels = catalog.executors?.[nextExecutor]?.models || [];
            await store.setConfig(
              sessionId,
              {
                selectedExecutor: nextExecutor,
                selectedModel: nextModels.length > 0 ? nextModels[0].id : null,
              },
              ExternalComposer,
            );
          };

          const handleModelChange = async (ev) => {
            await store.setConfig(sessionId, { selectedModel: ev.target.value || null }, ExternalComposer);
          };

          const handleSubmit = async () => {
            const text = draft.trim();
            if (!text || isRunning) return;
            const ok = await store.send(sessionId, text, ExternalComposer);
            if (ok) {
              setDraft('');
            }
          };

          const handleKeyDown = (ev) => {
            if (ev.key === 'Enter' && !ev.shiftKey && !ev.nativeEvent?.isComposing) {
              ev.preventDefault();
              void handleSubmit();
            }
          };

          const rejectAttachment = (ev) => {
            const files = ev.clipboardData?.files || ev.dataTransfer?.files;
            if (files && files.length > 0) {
              ev.preventDefault();
              store.setUiError(sessionId, '第一版执行器模式仅支持纯文本输入，暂不支持图片或附件。');
            }
          };

          const liveError = uiError || (run.status === 'failed' || run.status === 'cancelled' ? run.error : null);
          const liveWarning = run.warning || null;
          const showLiveCard = isRunning || Boolean(liveError) || Boolean(liveWarning);
          const canSend = !isRunning && !catalog.loading && !catalogError && currentModelValid && draft.trim().length > 0;
          const usageText = formatUsage(run.usage);

          return h('div', { className: 'dsh-se-root', 'data-dsh-session-executors': 'external' },
            showLiveCard
              ? h('div', {
                  className: 'dsh-se-live',
                  'data-kind': liveError && !isRunning ? 'error' : liveWarning ? 'warning' : 'running',
                },
                  h('div', { className: 'dsh-se-live-head' },
                    h('span', null,
                      isRunning
                        ? `${run.executorLabel || currentExecutorId} · ${run.model || state.selectedModel} — 运行中${run.toolStatus ? ` · ${run.toolStatus}` : ''}`
                        : `状态：${STATUS_LABELS[run.status] || run.status}`,
                    ),
                    usageText ? h('span', null, usageText) : null,
                  ),
                  liveError
                    ? h('div', { className: 'dsh-se-live-body' }, liveWarning ? `${liveError}\n${liveWarning}` : liveError)
                    : liveWarning
                      ? h('div', { className: 'dsh-se-live-body' }, liveWarning)
                      : run.text
                        ? h('div', { className: 'dsh-se-live-body' }, run.text)
                        : null,
                )
              : null,

            h('div', {
              className: 'dsh-se-card',
              onDragOver: (ev) => {
                if (ev.dataTransfer?.types?.includes('Files')) ev.preventDefault();
              },
              onDrop: rejectAttachment,
            },
              h('textarea', {
                ref: textareaRef,
                className: 'dsh-se-textarea',
                value: draft,
                disabled: isRunning,
                rows: 2,
                placeholder: catalogError
                  ? '当前执行器模型列表加载失败，请先点击刷新或切换执行器'
                  : `通过 ${currentExecCat?.label || currentExecutorId} 发送指令（Enter 发送，Shift+Enter 换行）…`,
                onChange: (ev) => setDraft(ev.target.value),
                onKeyDown: handleKeyDown,
                onPaste: rejectAttachment,
              }),

              h('div', { className: 'dsh-se-bar' },
                h('div', { className: 'dsh-se-left' },
                  h('button', {
                    type: 'button',
                    className: 'dsh-se-toggle-pill',
                    'data-active': 'true',
                    disabled: isRunning,
                    title: '关闭执行器模式，切回 DSH 原生模型',
                    onClick: () => void store.setConfig(sessionId, { executionMode: 'native' }, ExternalComposer),
                  },
                    h('span', { className: 'dsh-se-dot' }),
                    '执行器模式',
                  ),
                  h('span', { className: 'dsh-se-badge' }, '完全访问'),
                  h('span', { className: 'dsh-se-badge' }, `状态：${STATUS_LABELS[run.status] || run.status}`),
                ),

                h('div', { className: 'dsh-se-right' },
                  h('select', {
                    className: 'dsh-se-select',
                    'aria-label': '选择执行器',
                    value: currentExecutorId,
                    disabled: isRunning,
                    onChange: handleExecutorChange,
                  },
                    executorIds.map((id) => h('option', { key: id, value: id },
                      catalog.executors?.[id]?.label || (id === 'antigravity' ? 'Antigravity CLI' : 'Codex CLI'),
                    )),
                  ),

                  h('select', {
                    className: 'dsh-se-select',
                    'aria-label': '选择模型',
                    value: currentModelValid ? state.selectedModel : '',
                    disabled: isRunning || catalog.loading || models.length === 0,
                    onChange: handleModelChange,
                  },
                    models.length === 0
                      ? h('option', { value: '' }, catalog.loading ? '读取模型中…' : '无可用模型')
                      : [
                          !currentModelValid ? h('option', { key: '__empty', value: '' }, '请选择模型') : null,
                          ...models.map((m) => h('option', { key: m.id, value: m.id }, m.name)),
                        ],
                  ),

                  h('button', {
                    type: 'button',
                    className: 'dsh-se-icon-btn',
                    disabled: isRunning || catalog.loading,
                    title: '重新从 CLI 读取可用模型列表',
                    onClick: () => void store.loadCatalog(true),
                  }, '刷新'),

                  isRunning
                    ? h('button', {
                        type: 'button',
                        className: 'dsh-se-primary',
                        'data-stop': 'true',
                        onClick: () => void store.cancel(sessionId, ExternalComposer),
                      }, '停止')
                    : h('button', {
                        type: 'button',
                        className: 'dsh-se-primary',
                        disabled: !canSend,
                        onClick: () => void handleSubmit(),
                      }, '发送'),
                ),
              ),
            ),

            h('div', { className: 'dsh-se-meta' },
              h('span', null,
                nativeInfo.nativeSessionId
                  ? `原生会话：${nativeInfo.nativeSessionId.slice(0, 12)}…（已同步至 seq ${nativeInfo.confirmedThroughSeq}）`
                  : '原生会话：尚未建立（首次发送将自动创建并交接历史）',
              ),
              nativeInfo.nativeSessionId
                ? h('button', {
                    type: 'button',
                    className: 'dsh-se-link-btn',
                    disabled: isRunning,
                    onClick: () => void store.resetNative(sessionId, currentExecutorId, ExternalComposer),
                  }, '重置该执行器会话')
                : null,
            ),
          );
        }

        function NativeModeToggle(props) {
          useStoreTick();
          const sessionId = props.sessionId;
          useEffect(() => {
            if (!sessionId) return;
            store.ensureSubscribed(sessionId, ExternalComposer);
          }, [sessionId]);

          if (!sessionId) return null;
          const entry = store.getEntry(sessionId);
          const active = entry.state.executionMode === 'external';
          const isRunning = entry.run.status === 'running';

          return h('button', {
            type: 'button',
            className: 'dsh-se-toggle-pill',
            'data-active': active ? 'true' : 'false',
            disabled: isRunning,
            title: '开启执行器模式，切换使用 Antigravity CLI 或 Codex CLI 执行本会话',
            onClick: () => void store.setConfig(sessionId, { executionMode: 'external' }, ExternalComposer),
          },
            h('span', { className: 'dsh-se-dot' }),
            '执行器',
          );
        }

        scope.slots.inject('conversation.input.right', () => scope.slots.register(
          {
            name: 'conversation.input.right',
            id: 'dsh-session-executors-toggle',
            order: 90,
            inject: (sessionId) => ({ sessionId }),
          },
          NativeModeToggle,
        ));

        scope.effect(() => () => { store.dispose(); }, 'dsh-session-executors: client cleanup');
      });
    }

    return {
      inject: ['slots', 'remote'],
      apply,
    };
  },
});

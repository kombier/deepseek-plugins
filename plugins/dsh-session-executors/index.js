import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  EXECUTOR_ID as AGY_ID,
  EXECUTOR_LABEL as AGY_LABEL,
  listAgyModels,
  runAgyTurn,
} from './lib/antigravity.mjs';
import {
  EXECUTOR_ID as CODEX_ID,
  EXECUTOR_LABEL as CODEX_LABEL,
  listCodexModels,
  runCodexTurn,
} from './lib/codex.mjs';
import { assertTextOnlyUserMessages, buildHandoffPrompt } from './lib/handoff.mjs';
import {
  commitExternalStep,
  createUserMessage,
  readLiveSurfaceTurns,
  resolveAgentForSession,
} from './lib/session-bridge.mjs';

export const name = 'session-executors';
export const inject = ['sessions', 'sessionQuery', 'storage', 'agents', 'typert'];

const SUPPORTED_DSH_VERSION = '0.2.2-rc.5';
const REMOTE_NAMESPACE = 'sessionExecutors';
const STORAGE_UNIT_NAME = 'session_executors';
const STORAGE_TABLE_SESSIONS = 'sessions';
const MODEL_CACHE_TTL_MS = 60 * 1000;

const EXECUTORS = {
  [AGY_ID]: {
    id: AGY_ID,
    label: AGY_LABEL,
    listModels: listAgyModels,
    runTurn: runAgyTurn,
  },
  [CODEX_ID]: {
    id: CODEX_ID,
    label: CODEX_LABEL,
    listModels: listCodexModels,
    runTurn: runCodexTurn,
  },
};

function defaultSessionRecord() {
  return {
    executionMode: 'native',
    selectedExecutor: AGY_ID,
    selectedModel: null,
    executors: {
      [AGY_ID]: { nativeSessionId: null, confirmedThroughSeq: -1 },
      [CODEX_ID]: { nativeSessionId: null, confirmedThroughSeq: -1 },
    },
  };
}

function normalizeSessionRecord(raw) {
  const base = defaultSessionRecord();
  if (!raw || typeof raw !== 'object') return base;
  const executionMode = raw.executionMode === 'external' ? 'external' : 'native';
  const selectedExecutor = raw.selectedExecutor && EXECUTORS[raw.selectedExecutor]
    ? raw.selectedExecutor
    : base.selectedExecutor;
  const selectedModel = typeof raw.selectedModel === 'string' && raw.selectedModel.trim()
    ? raw.selectedModel.trim()
    : null;

  const executors = {};
  for (const id of Object.keys(EXECUTORS)) {
    const src = raw.executors?.[id];
    executors[id] = {
      nativeSessionId: typeof src?.nativeSessionId === 'string' && src.nativeSessionId.trim()
        ? src.nativeSessionId.trim()
        : null,
      confirmedThroughSeq: typeof src?.confirmedThroughSeq === 'number' && Number.isSafeInteger(src.confirmedThroughSeq)
        ? src.confirmedThroughSeq
        : -1,
    };
  }
  return { executionMode, selectedExecutor, selectedModel, executors };
}

function resolveDshAnchor() {
  const candidates = [];
  const install = process.env.DSH_INSTALL_DIR;
  if (install) {
    candidates.push(join(install, 'package.json'));
    candidates.push(join(install, 'node_modules', '@deepseek-ai', 'dsh', 'package.json'));
  }
  if (process.resourcesPath) {
    candidates.push(join(process.resourcesPath, 'app.asar', 'dsh', 'node_modules', '@deepseek-ai', 'dsh', 'package.json'));
  }
  if (typeof process.argv[1] === 'string' && process.argv[1].length > 0) {
    let dir = dirname(process.argv[1]);
    for (let depth = 0; depth < 4; depth += 1) {
      candidates.push(join(dir, 'package.json'));
      candidates.push(join(dir, 'node_modules', '@deepseek-ai', 'dsh', 'package.json'));
      const parent = dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  }
  for (const candidate of candidates) {
    if (!existsSync(candidate)) continue;
    try {
      const manifest = createRequire(candidate)(candidate);
      if (manifest?.name === '@deepseek-ai/dsh') {
        return candidate;
      }
    } catch {
      // keep probing remaining candidates
    }
  }
  return null;
}

async function loadHostProtocolModules() {
  const anchor = resolveDshAnchor();
  if (!anchor) {
    throw new Error('Cannot locate running DSH installation; DSH_INSTALL_DIR or packaged Desktop is required.');
  }
  const req = createRequire(anchor);
  const manifest = req(anchor);
  if (manifest?.name !== '@deepseek-ai/dsh' || manifest?.version !== SUPPORTED_DSH_VERSION) {
    throw new Error(
      `@local/dsh-session-executors 仅适配 DSH ${SUPPORTED_DSH_VERSION}（当前版本为 ${manifest?.version || 'unknown'}）。`,
    );
  }
  const typertProtocol = await import(pathToFileURL(req.resolve('@deepseek-ai/dsh-typert-protocol')).href);
  return { typertProtocol, version: manifest.version };
}

/**
 * Apply TC39 `@Remote` method metadata in plain ESM without TypeScript decorators.
 * Accepts either a class prototype (preferred, runs once per class) or an instance.
 */
export function attachRemoteMethod(prototypeOrInstance, Remote, methodName, options) {
  const isPrototype = Object.prototype.hasOwnProperty.call(prototypeOrInstance, methodName);
  const proto = isPrototype ? prototypeOrInstance : Object.getPrototypeOf(prototypeOrInstance);
  const receiver = isPrototype ? Object.create(prototypeOrInstance) : prototypeOrInstance;
  const fn = proto[methodName];
  if (typeof fn !== 'function') {
    throw new Error(`Remote method "${methodName}" not found on prototype`);
  }
  const initializers = [];
  const decorator = options ? Remote(options) : Remote;
  decorator(fn, {
    kind: 'method',
    name: methodName,
    static: false,
    private: false,
    addInitializer(init) {
      initializers.push(init);
    },
  });
  for (const init of initializers) {
    init.call(receiver);
  }
}

/**
 * Simple async push queue implementing AsyncIterable for Gateway Remote streams.
 */
function createAsyncEventStream(signal, onClose) {
  const queue = [];
  let waiter = null;
  let closed = false;

  const close = () => {
    if (closed) return;
    closed = true;
    if (signal) signal.removeEventListener('abort', close);
    if (typeof onClose === 'function') onClose();
    if (waiter) {
      const resolve = waiter;
      waiter = null;
      resolve({ value: undefined, done: true });
    }
  };

  if (signal) {
    if (signal.aborted) {
      close();
    } else {
      signal.addEventListener('abort', close, { once: true });
    }
  }

  return {
    push(frame) {
      if (closed) return;
      if (waiter) {
        const resolve = waiter;
        waiter = null;
        resolve({ value: frame, done: false });
      } else {
        queue.push(frame);
      }
    },
    close,
    iterable: {
      [Symbol.asyncIterator]() {
        return {
          next() {
            if (queue.length > 0) {
              return Promise.resolve({ value: queue.shift(), done: false });
            }
            if (closed) {
              return Promise.resolve({ value: undefined, done: true });
            }
            return new Promise((resolve) => {
              waiter = resolve;
            });
          },
          return() {
            close();
            return Promise.resolve({ value: undefined, done: true });
          },
        };
      },
    },
  };
}

function readSessionResource(request) {
  const id = request && typeof request === 'object' ? request.sessionId : undefined;
  return typeof id === 'string' && id.trim().length > 0 ? id.trim() : undefined;
}

const SESSION_RESOURCES = Object.freeze({ session: readSessionResource });

/**
 * Core session-executor controller (usable directly in Cordis Host and in isolated DSH-core verification).
 */
export function createExecutorController(ctx, config = {}) {
  const executorMap = config.executors || EXECUTORS;
  const sessionStates = new Map();
  const activeRuns = new Map(); // sessionId -> ActiveRunEntry (created synchronously before any await!)
  const pendingPreSteps = new Map(); // sessionId -> PendingPreStepEntry
  const lastRunSnapshots = new Map(); // sessionId -> RunSnapshot
  const streamSubscribers = new Map(); // sessionId -> Set<AsyncEventStream>
  const ownedColdHandles = new Map(); // sessionId -> () => Promise<void>

  let kvUnit = null;
  let writeChain = Promise.resolve();
  let disposed = false;
  let unregisterPreStep = null;

  const modelCatalogCache = new Map();

  async function initStorage() {
    const backend = ctx.storage?.backend?.get?.('json');
    if (!backend?.kv?.open) return;
    kvUnit = await backend.kv.open({
      name: STORAGE_UNIT_NAME,
      version: 1,
      tables: [STORAGE_TABLE_SESSIONS],
      hasGlobal: false,
      layout: 'single',
    });
    const loaded = await kvUnit.loadAll();
    const savedSessions = loaded?.tables?.[STORAGE_TABLE_SESSIONS];
    if (savedSessions && typeof savedSessions === 'object') {
      for (const [sessionId, rec] of Object.entries(savedSessions)) {
        sessionStates.set(sessionId, normalizeSessionRecord(rec));
      }
    }
  }

  /**
   * Persist session state through the serialized write chain.
   * Rejections ALWAYS propagate to callers (never swallowed), while keeping the chain healthy for future writes.
   */
  function persistSession(sessionId, record) {
    if (disposed) {
      return Promise.reject(new Error('插件已停用，无法持久化会话执行器状态。'));
    }
    if (!kvUnit) return Promise.resolve();
    const snapshot = structuredClone(record);
    const op = writeChain.then(() => kvUnit.putRecord(STORAGE_TABLE_SESSIONS, sessionId, snapshot));
    writeChain = op.catch(() => {});
    return op;
  }

  function getSessionState(sessionId) {
    let rec = sessionStates.get(sessionId);
    if (!rec) {
      rec = defaultSessionRecord();
      sessionStates.set(sessionId, rec);
    }
    return rec;
  }

  function getRunSnapshot(sessionId) {
    const active = activeRuns.get(sessionId);
    if (active) return { ...active.snapshot };
    return lastRunSnapshots.get(sessionId) || {
      status: 'idle',
      executor: null,
      executorLabel: null,
      model: null,
      nativeSessionId: null,
      text: '',
      toolStatus: null,
      error: null,
      warning: null,
      usage: null,
      startedAt: null,
      finishedAt: null,
    };
  }

  function buildClientPayload(sessionId) {
    return {
      sessionId,
      state: structuredClone(getSessionState(sessionId)),
      run: getRunSnapshot(sessionId),
    };
  }

  function emitStream(sessionId, event, data) {
    const subs = streamSubscribers.get(sessionId);
    if (!subs || subs.size === 0) return;
    for (const stream of subs) {
      stream.push({ event, data });
    }
  }

  function subscribeEvents(sessionId, signal) {
    let subs = streamSubscribers.get(sessionId);
    if (!subs) {
      subs = new Set();
      streamSubscribers.set(sessionId, subs);
    }
    const stream = createAsyncEventStream(signal, () => {
      subs.delete(stream);
      if (subs.size === 0) streamSubscribers.delete(sessionId);
    });
    subs.add(stream);
    stream.push({ event: 'state', data: buildClientPayload(sessionId) });
    return stream.iterable;
  }

  async function fetchCatalog(refresh = false, signal) {
    const now = Date.now();
    const entries = await Promise.all(
      Object.values(executorMap).map(async (exec) => {
        const cached = modelCatalogCache.get(exec.id);
        if (!refresh && cached && !cached.error && (now - cached.fetchedAt) < MODEL_CACHE_TTL_MS) {
          return [exec.id, cached];
        }
        try {
          const binaryOverride = exec.id === AGY_ID ? config.agyBinary : config.codexBinary;
          const res = await exec.listModels({ binary: binaryOverride, signal });
          const entry = {
            id: exec.id,
            label: exec.label,
            fetchedAt: Date.now(),
            binary: res.binary,
            models: res.models,
            error: null,
          };
          modelCatalogCache.set(exec.id, entry);
          return [exec.id, entry];
        } catch (err) {
          const entry = {
            id: exec.id,
            label: exec.label,
            fetchedAt: Date.now(),
            binary: null,
            models: [],
            error: err instanceof Error ? err.message : String(err),
          };
          modelCatalogCache.set(exec.id, entry);
          return [exec.id, entry];
        }
      }),
    );
    return Object.fromEntries(entries);
  }

  async function updateConfig({ sessionId, executionMode, selectedExecutor, selectedModel }) {
    if (!sessionId || typeof sessionId !== 'string') {
      throw new Error('缺少有效的 sessionId。');
    }
    if (activeRuns.has(sessionId)) {
      throw new Error('当前会话正在执行外部回合，请先停止本轮再切换模式、执行器或模型。');
    }
    const current = getSessionState(sessionId);
    const next = structuredClone(current);

    if (executionMode !== undefined) {
      if (executionMode !== 'native' && executionMode !== 'external') {
        throw new Error(`不支持的执行模式: ${String(executionMode)}`);
      }
      next.executionMode = executionMode;
    }

    if (selectedExecutor !== undefined) {
      if (!executorMap[selectedExecutor]) {
        throw new Error(`不支持的执行器: ${String(selectedExecutor)}`);
      }
      if (selectedExecutor !== next.selectedExecutor) {
        next.selectedExecutor = selectedExecutor;
        if (selectedModel === undefined) {
          next.selectedModel = null;
        }
      }
    }

    if (selectedModel !== undefined) {
      next.selectedModel = typeof selectedModel === 'string' && selectedModel.trim()
        ? selectedModel.trim()
        : null;
    }

    // Persist first; only commit in-memory state after durable persistence succeeds (I-08).
    await persistSession(sessionId, next);
    sessionStates.set(sessionId, next);
    const payload = buildClientPayload(sessionId);
    emitStream(sessionId, 'state', payload);
    return payload;
  }

  async function resetNativeSession({ sessionId, executorId }) {
    if (!sessionId || typeof sessionId !== 'string') {
      throw new Error('缺少有效的 sessionId。');
    }
    if (activeRuns.has(sessionId)) {
      throw new Error('当前会话正在执行中，请先停止后再重置原生会话映射。');
    }
    if (!executorMap[executorId]) {
      throw new Error(`未知执行器: ${String(executorId)}`);
    }
    const next = structuredClone(getSessionState(sessionId));
    next.executors[executorId] = { nativeSessionId: null, confirmedThroughSeq: -1 };
    await persistSession(sessionId, next);
    sessionStates.set(sessionId, next);
    const payload = buildClientPayload(sessionId);
    emitStream(sessionId, 'state', payload);
    return payload;
  }

  async function persistDiscoveredNativeId(sessionId, executorId, nativeSessionId) {
    if (!nativeSessionId) return { ok: true };
    const current = getSessionState(sessionId);
    if (current.executors[executorId]?.nativeSessionId === nativeSessionId) {
      return { ok: true };
    }
    const next = structuredClone(current);
    next.executors[executorId] = {
      ...(next.executors[executorId] || { nativeSessionId: null, confirmedThroughSeq: -1 }),
      nativeSessionId,
    };
    try {
      await persistSession(sessionId, next);
      sessionStates.set(sessionId, next);
      emitStream(sessionId, 'state', buildClientPayload(sessionId));
      return { ok: true };
    } catch (err) {
      // Keep in-memory association to prevent losing the discovered ID during this host lifetime,
      // and surface the durable write error loudly to the caller.
      sessionStates.set(sessionId, next);
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  }

  /**
   * Register the public `agent/pre-step` waterfall handler so external turns execute
   * INSIDE `ReactAgent`'s native turn boundary (advancing `phase.lastTurn` natively and
   * sharing `agent.status` / `agent.cancel()` without touching private fields).
   */
  function attachPreStepHook() {
    if (typeof ctx.on !== 'function' || unregisterPreStep) return;
    // Register with `{ prepend: true }` so external turns intercept BEFORE `dsh-compaction-basic`
    // and never trigger native summary LLM calls; native turns still pass straight through `next()` (R1-N01).
    unregisterPreStep = ctx.on('agent/pre-step', async (payload, next) => {
      const { agent, messages, turn, step, signal: preStepSignal } = payload;
      const pending = pendingPreSteps.get(agent.id);
      if (!pending) return next();

      const matched = Array.isArray(messages)
        && messages.some((m) => m && m.id === pending.triggerMessageId);
      if (!matched) return next();

      pendingPreSteps.delete(agent.id);
      return await pending.executeInsideTurn({ agent, messages, turn, step, preStepSignal });
    }, { prepend: true });
  }

  async function cancelRun(sessionId) {
    if (!sessionId || typeof sessionId !== 'string') {
      throw new Error('缺少有效的 sessionId。');
    }
    const active = activeRuns.get(sessionId);
    if (!active) {
      return buildClientPayload(sessionId);
    }
    active.controller.abort(new Error('user-cancelled'));
    if (active.agent && active.agent.status === 'running') {
      try {
        active.agent.cancel({ kind: 'user' }, { keepInbox: true });
      } catch {
        // Ignore if agent already converged.
      }
    }
    await active.donePromise;
    return buildClientPayload(sessionId);
  }

  async function startExternalTurn({ sessionId, text, attachments }) {
    if (disposed) {
      throw new Error('插件已停用。');
    }
    if (!sessionId || typeof sessionId !== 'string') {
      throw new Error('缺少有效的 sessionId。');
    }
    if (Array.isArray(attachments) && attachments.length > 0) {
      throw new Error('第一版执行器模式仅支持纯文本输入，暂不支持图片或附件；为避免静默忽略，已阻止本次发送。');
    }
    const userText = typeof text === 'string' ? text.trim() : '';
    if (!userText) {
      throw new Error('请输入要发送的文本内容。');
    }
    if (activeRuns.has(sessionId)) {
      throw new Error('当前会话已有外部执行正在运行或准备中，请等待完成或先点击停止。');
    }

    const state = structuredClone(getSessionState(sessionId));
    if (state.executionMode !== 'external') {
      throw new Error('当前会话未开启执行器模式。');
    }
    const executor = executorMap[state.selectedExecutor];
    if (!executor) {
      throw new Error('尚未选择有效的外部执行器。');
    }
    if (!state.selectedModel) {
      throw new Error(`请先为 ${executor.label} 选择一个可用模型。`);
    }
    const liveAgent = typeof ctx.agents?.get === 'function' ? ctx.agents.get(sessionId) : undefined;
    if (liveAgent && liveAgent.status !== 'idle') {
      throw new Error('当前 DSH 原生会话仍在运行中，请先停止原生执行后再启动外部执行器。');
    }

    // Create the unified cancellable run entry SYNCHRONOUSLY before ANY await (I-10).
    const controller = new AbortController();
    const execState = state.executors[executor.id] || { nativeSessionId: null, confirmedThroughSeq: -1 };
    const runSnapshot = {
      status: 'running',
      executor: executor.id,
      executorLabel: executor.label,
      model: state.selectedModel,
      nativeSessionId: execState.nativeSessionId,
      deltaCount: 0,
      text: '',
      toolStatus: '准备执行…',
      error: null,
      warning: null,
      usage: null,
      startedAt: Date.now(),
      finishedAt: null,
    };

    const activeEntry = {
      controller,
      agent: null,
      snapshot: runSnapshot,
      donePromise: null,
    };
    activeRuns.set(sessionId, activeEntry);
    emitStream(sessionId, 'state', buildClientPayload(sessionId));

    const donePromise = (async () => {
      try {
        // 1. Validate model in live CLI catalog (abortable during preparation).
        const catalog = await fetchCatalog(false, controller.signal);
        if (controller.signal.aborted) {
          runSnapshot.status = 'cancelled';
          runSnapshot.error = '已在启动前取消本轮外部执行。';
          runSnapshot.toolStatus = null;
          runSnapshot.finishedAt = Date.now();
          return;
        }
        const execCatalog = catalog[executor.id];
        if (!execCatalog || execCatalog.error) {
          throw new Error(execCatalog?.error || `${executor.label} 模型列表不可用，请先刷新模型列表。`);
        }
        if (!execCatalog.models.some((m) => m.id === state.selectedModel)) {
          throw new Error(`模型 "${state.selectedModel}" 不在 ${executor.label} 当前可用模型列表中，请重新选择。`);
        }

        // 2. Resolve live DSH Agent & workspace cwd.
        const { agent, session, cwd, disposeHandle } = await resolveAgentForSession(ctx, sessionId);
        if (disposeHandle) {
          ownedColdHandles.set(sessionId, disposeHandle);
        }
        activeEntry.agent = agent;

        if (controller.signal.aborted) {
          runSnapshot.status = 'cancelled';
          runSnapshot.error = '已在启动前取消本轮外部执行。';
          runSnapshot.toolStatus = null;
          runSnapshot.finishedAt = Date.now();
          return;
        }

        // 3. Check REAL agent.status ('idle' | 'running') (I-03).
        if (agent.status !== 'idle') {
          throw new Error('当前 DSH 原生会话仍在运行中，请先停止原生执行后再启动外部执行器。');
        }
        if (typeof agent.model?.current === 'function' && agent.model.current() === undefined) {
          throw new Error('当前 DSH 会话尚未初始化默认模型，请先在原生模式下确认会话已就绪后再开启执行器模式。');
        }

        // 4. Validate live visible surface readability before opening a turn (I-04, I-05).
        readLiveSurfaceTurns(session);
        runSnapshot.toolStatus = null;

        if (controller.signal.aborted) {
          runSnapshot.status = 'cancelled';
          runSnapshot.error = '已在启动前取消本轮外部执行。';
          runSnapshot.finishedAt = Date.now();
          return;
        }

        // 5. Execute inside ReactAgent's own turn boundary via public `agent/pre-step` waterfall (I-02, I-03, R1-N01..N03).
        const userMessage = createUserMessage(userText);
        let preStepInvoked = false;
        let preStepOutcome = null;

        const appendWarning = (msg) => {
          if (!msg) return;
          runSnapshot.warning = runSnapshot.warning ? `${runSnapshot.warning}；${msg}` : msg;
        };

        const executeInsideTurn = async ({ messages, turn, step, preStepSignal }) => {
          preStepInvoked = true;
          const claimedMessages = Array.isArray(messages) && messages.length > 0
            ? messages
            : [userMessage];
          const extraUserMessages = claimedMessages.filter((m) => m && m.id !== userMessage.id);

          const combinedAbort = new AbortController();
          const forwardAbort = () => {
            if (!combinedAbort.signal.aborted) combinedAbort.abort();
          };
          if (controller.signal.aborted || preStepSignal.aborted) {
            combinedAbort.abort();
          } else {
            controller.signal.addEventListener('abort', forwardAbort, { once: true });
            preStepSignal.addEventListener('abort', forwardAbort, { once: true });
          }

          let nativeIdPersistPromise = Promise.resolve({ ok: true });
          let stepCommitted = false;
          try {
            // Reject any non-text blocks (image/file/etc.) in the full claimed batch before calling external CLI (R2-N01).
            assertTextOnlyUserMessages(claimedMessages);

            const visibleTurns = readLiveSurfaceTurns(session);
            const handoff = buildHandoffPrompt({
              executorLabel: executor.label,
              hasNativeSession: Boolean(execState.nativeSessionId),
              confirmedThroughSeq: execState.confirmedThroughSeq,
              visibleTurns,
              extraUserMessages,
              currentUserText: userText,
              cwd,
            });
            runSnapshot.deltaCount = handoff.deltaCount;

            const binaryOverride = executor.id === AGY_ID ? config.agyBinary : config.codexBinary;
            const result = await executor.runTurn({
              binary: binaryOverride,
              cwd,
              model: state.selectedModel,
              prompt: handoff.prompt,
              nativeSessionId: execState.nativeSessionId,
              signal: combinedAbort.signal,
              onEvent(ev) {
                if (ev.type === 'init' && ev.nativeSessionId) {
                  runSnapshot.nativeSessionId = ev.nativeSessionId;
                  // Persist discovered nativeSessionId immediately without advancing cursor (I-06).
                  nativeIdPersistPromise = persistDiscoveredNativeId(sessionId, executor.id, ev.nativeSessionId);
                  emitStream(sessionId, 'state', buildClientPayload(sessionId));
                } else if (ev.type === 'text_delta' && ev.text) {
                  runSnapshot.text += ev.text;
                  emitStream(sessionId, 'delta', { text: ev.text, fullText: runSnapshot.text });
                } else if (ev.type === 'tool_status') {
                  runSnapshot.toolStatus = `${ev.label || ev.stepType} (${ev.state || 'running'})`;
                  emitStream(sessionId, 'tool', { toolStatus: runSnapshot.toolStatus });
                }
              },
            });

            runSnapshot.usage = result.usage || null;
            runSnapshot.toolStatus = null;

            const finalNativeId = result.nativeSessionId || runSnapshot.nativeSessionId;
            if (finalNativeId) {
              runSnapshot.nativeSessionId = finalNativeId;
              nativeIdPersistPromise = persistDiscoveredNativeId(sessionId, executor.id, finalNativeId);
            }
            const idPersistRes = await nativeIdPersistPromise;

            if (result.ok) {
              runSnapshot.text = result.text;
              const { assistantSeq, userSeq, flushError } = await commitExternalStep(ctx, session, {
                turn,
                step,
                userMessages: claimedMessages,
                assistantText: result.text,
                executorId: executor.id,
                model: state.selectedModel,
                usage: result.usage,
                interrupted: false,
              });
              stepCommitted = true;

              const nextState = structuredClone(getSessionState(sessionId));
              const target = nextState.executors[executor.id] || { nativeSessionId: null, confirmedThroughSeq: -1 };
              if (finalNativeId) target.nativeSessionId = finalNativeId;
              const committedSeq = assistantSeq ?? userSeq;

              if (flushError) {
                // Session durability flush failed: do NOT advance confirmedThroughSeq in KV (I-08).
                appendWarning(`本轮已写入内存会话，但 DSH Session 持久化 flush 失败，未推进确认游标: ${flushError}`);
              } else if (typeof committedSeq === 'number' && committedSeq > target.confirmedThroughSeq) {
                target.confirmedThroughSeq = committedSeq;
              }
              nextState.executors[executor.id] = target;

              try {
                await persistSession(sessionId, nextState);
                sessionStates.set(sessionId, nextState);
              } catch (persistErr) {
                // Keep in-memory state updated, but DO NOT report clean success when durable write fails (I-08).
                sessionStates.set(sessionId, nextState);
                appendWarning(`本轮已执行并写入 DSH 会话，但插件关联状态持久化失败（重载后可能丢失原生 ID 或游标）: ${persistErr instanceof Error ? persistErr.message : String(persistErr)}`);
              }

              if (!idPersistRes.ok) {
                appendWarning(`原生 ID 持久化曾失败: ${idPersistRes.error}`);
              }
              if (result.cleanupWarning) {
                appendWarning(result.cleanupWarning);
              }

              runSnapshot.finishedAt = Date.now();
              runSnapshot.status = 'completed';
              preStepOutcome = { kind: 'completed' };
              // Returning `{ kind: 'enter', messages: [] }` lets ReactAgent skip its native LLM call,
              // append `turn/end { kind: 'completed' }`, and advance `phase.lastTurn = turn` cleanly.
              return { kind: 'enter', messages: [] };
            }

            if (result.cancelled || combinedAbort.signal.aborted) {
              // Retain all claimed user messages (and any partial reply) in visible history without advancing cursor (R1-N02, I-06).
              const cancelCommit = await commitExternalStep(ctx, session, {
                turn,
                step,
                userMessages: claimedMessages,
                assistantText: result.text || '',
                executorId: executor.id,
                model: state.selectedModel,
                usage: result.usage,
                interrupted: true,
              });
              stepCommitted = true;
              if (cancelCommit.flushError) {
                appendWarning(`取消后持久化会话历史失败: ${cancelCommit.flushError}`);
              }
              if (result.cleanupWarning) {
                appendWarning(result.cleanupWarning);
              }

              const cancelNote = result.error
                || '已取消本轮外部执行（已终止插件进程组；若期间已修改本地文件，更改不会被自动撤销）。';
              runSnapshot.error = !idPersistRes.ok
                ? `${cancelNote}（另：原生 ID 持久化失败: ${idPersistRes.error}）`
                : cancelNote;
              runSnapshot.finishedAt = Date.now();
              runSnapshot.status = 'cancelled';
              preStepOutcome = { kind: 'cancelled' };

              if (!preStepSignal.aborted) {
                agent.cancel({ kind: 'user' }, { keepInbox: true });
              }
              preStepSignal.throwIfAborted();
              throw new Error(runSnapshot.error);
            }

            // Failure branch: retain all claimed user messages (and any partial reply); confirmedThroughSeq NOT advanced (R1-N02, I-06).
            const baseFail = result.error || `${executor.label} 执行失败。`;
            const fullFail = !idPersistRes.ok
              ? `${baseFail}（另：原生 ID 持久化失败: ${idPersistRes.error}）`
              : baseFail;
            const failCommit = await commitExternalStep(ctx, session, {
              turn,
              step,
              userMessages: claimedMessages,
              assistantText: result.text || '',
              executorId: executor.id,
              model: state.selectedModel,
              usage: result.usage,
              interrupted: false,
            });
            stepCommitted = true;
            if (failCommit.flushError) {
              appendWarning(`失败后持久化用户输入失败: ${failCommit.flushError}`);
            }
            if (result.cleanupWarning) {
              appendWarning(result.cleanupWarning);
            }
            runSnapshot.error = fullFail;
            runSnapshot.finishedAt = Date.now();
            runSnapshot.status = 'failed';
            preStepOutcome = { kind: 'failed' };
            throw new Error(fullFail);
          } catch (err) {
            if (!stepCommitted) {
              try {
                const fallbackCommit = await commitExternalStep(ctx, session, {
                  turn,
                  step,
                  userMessages: claimedMessages,
                  assistantText: '',
                  executorId: executor.id,
                  model: state.selectedModel,
                  usage: null,
                  interrupted: combinedAbort.signal.aborted || controller.signal.aborted,
                });
                stepCommitted = true;
                if (fallbackCommit.flushError) {
                  appendWarning(`异常后持久化用户输入失败: ${fallbackCommit.flushError}`);
                }
              } catch {
                // Best-effort retention; never hide the original exception.
              }
            }
            if (runSnapshot.status === 'running') {
              const isCancelled = combinedAbort.signal.aborted || controller.signal.aborted;
              runSnapshot.status = isCancelled ? 'cancelled' : 'failed';
              runSnapshot.toolStatus = null;
              runSnapshot.finishedAt = Date.now();
              runSnapshot.error = err instanceof Error ? err.message : String(err);
              preStepOutcome = { kind: runSnapshot.status };
            }
            throw err;
          } finally {
            controller.signal.removeEventListener('abort', forwardAbort);
            preStepSignal.removeEventListener('abort', forwardAbort);
          }
        };

        pendingPreSteps.set(sessionId, {
          triggerMessageId: userMessage.id,
          executeInsideTurn,
        });

        try {
          agent.followup(userMessage);
          await agent.whenIdle();
        } finally {
          pendingPreSteps.delete(sessionId);
        }

        if (!preStepInvoked && !preStepOutcome) {
          throw new Error('DSH 原生 Agent 未触发 agent/pre-step 钩子（可能被前置规则拦截或中途取消），本轮外部执行未启动。');
        }
        if (runSnapshot.status === 'running') {
          // Belt-and-suspenders convergence if ReactAgent ended the turn after an uncaught pre-step error (R1-N03).
          runSnapshot.status = controller.signal.aborted ? 'cancelled' : 'failed';
          runSnapshot.toolStatus = null;
          runSnapshot.finishedAt = Date.now();
          runSnapshot.error = runSnapshot.error || '外部执行器回合异常终止，状态已收敛。';
        }
      } catch (err) {
        if (runSnapshot.status === 'running') {
          runSnapshot.status = controller.signal.aborted ? 'cancelled' : 'failed';
          runSnapshot.finishedAt = Date.now();
          runSnapshot.toolStatus = null;
          runSnapshot.error = err instanceof Error ? err.message : String(err);
        }
      } finally {
        lastRunSnapshots.set(sessionId, { ...runSnapshot });
        if (activeRuns.get(sessionId) === activeEntry) {
          activeRuns.delete(sessionId);
        }
        emitStream(sessionId, 'state', buildClientPayload(sessionId));
      }
    })();

    activeEntry.donePromise = donePromise;
    return buildClientPayload(sessionId);
  }

  async function dispose() {
    disposed = true;
    if (unregisterPreStep) {
      try { unregisterPreStep(); } catch {}
      unregisterPreStep = null;
    }
    pendingPreSteps.clear();

    const pending = [];
    for (const active of activeRuns.values()) {
      active.controller.abort(new Error('plugin-disposed'));
      if (active.agent && active.agent.status === 'running') {
        try { active.agent.cancel({ kind: 'disposed' }, { keepInbox: true }); } catch {}
      }
      if (active.donePromise) pending.push(active.donePromise);
    }
    await Promise.allSettled(pending);

    for (const disposeHandle of ownedColdHandles.values()) {
      await disposeHandle().catch(() => {});
    }
    ownedColdHandles.clear();

    for (const subs of streamSubscribers.values()) {
      for (const stream of [...subs]) {
        stream.close();
      }
    }
    streamSubscribers.clear();

    await writeChain;
    if (kvUnit?.close) {
      try { await kvUnit.close(); } catch {}
      kvUnit = null;
    }
  }

  attachPreStepHook();

  return {
    initStorage,
    fetchCatalog,
    getSessionState,
    getRunSnapshot,
    buildClientPayload,
    subscribeEvents,
    updateConfig,
    startExternalTurn,
    cancelRun,
    resetNativeSession,
    dispose,
  };
}

/**
 * Create the authenticated & resource-authorized `TypertRemoteService` class bound to the running DSH protocol.
 */
export function buildRemoteServiceClass(TypertRemoteService, Remote) {
  class SessionExecutorsRemoteService extends TypertRemoteService {
    static inject = inject;

    constructor(ctx, config = {}) {
      super(ctx, REMOTE_NAMESPACE);
      this._controller = createExecutorController(ctx, config);

      ctx.effect(() => async () => {
        await this._controller.dispose();
      }, 'dsh-session-executors: controller cleanup');
    }

    async init() {
      await this._controller.initStorage();
    }

    async models(request, signal) {
      const refresh = Boolean(request && request.refresh);
      const executors = await this._controller.fetchCatalog(refresh, signal);
      return { executors };
    }

    async getSession(request, signal) {
      void signal;
      const sessionId = readSessionResource(request);
      if (!sessionId) throw new Error('Missing sessionId');
      return this._controller.buildClientPayload(sessionId);
    }

    async setConfig(request, signal) {
      void signal;
      return await this._controller.updateConfig(request || {});
    }

    async send(request, signal) {
      void signal;
      return await this._controller.startExternalTurn(request || {});
    }

    async cancel(request, signal) {
      void signal;
      const sessionId = readSessionResource(request);
      return await this._controller.cancelRun(sessionId);
    }

    async resetNative(request, signal) {
      void signal;
      return await this._controller.resetNativeSession(request || {});
    }

    events(request, signal) {
      const sessionId = readSessionResource(request);
      if (!sessionId) throw new Error('Missing sessionId');
      return this._controller.subscribeEvents(sessionId, signal);
    }
  }

  attachRemoteMethod(SessionExecutorsRemoteService.prototype, Remote, 'models');
  attachRemoteMethod(SessionExecutorsRemoteService.prototype, Remote, 'getSession', { resources: SESSION_RESOURCES });
  attachRemoteMethod(SessionExecutorsRemoteService.prototype, Remote, 'setConfig', { resources: SESSION_RESOURCES });
  attachRemoteMethod(SessionExecutorsRemoteService.prototype, Remote, 'send', { resources: SESSION_RESOURCES });
  attachRemoteMethod(SessionExecutorsRemoteService.prototype, Remote, 'cancel', { resources: SESSION_RESOURCES });
  attachRemoteMethod(SessionExecutorsRemoteService.prototype, Remote, 'resetNative', { resources: SESSION_RESOURCES });
  attachRemoteMethod(SessionExecutorsRemoteService.prototype, Remote, 'events', { mode: 'stream', resources: SESSION_RESOURCES });

  return SessionExecutorsRemoteService;
}

export async function apply(ctx, config = {}) {
  const { typertProtocol } = await loadHostProtocolModules();
  const ServiceClass = buildRemoteServiceClass(
    typertProtocol.TypertRemoteService,
    typertProtocol.Remote,
  );
  const service = new ServiceClass(ctx, config);
  await service.init();
}

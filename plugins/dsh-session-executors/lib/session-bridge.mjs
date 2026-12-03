import { randomUUID } from 'node:crypto';
import { extractVisibleSurfaceTurns } from './handoff.mjs';

/**
 * Map adapter usage to DSH's canonical `TokenUsage` shape (omit missing/invalid numbers).
 */
export function toDshTokenUsage(usage) {
  if (!usage || typeof usage !== 'object') return undefined;
  const inputTokens = typeof usage.inputTokens === 'number' && Number.isFinite(usage.inputTokens)
    ? Math.max(0, Math.trunc(usage.inputTokens))
    : undefined;
  const outputTokens = typeof usage.outputTokens === 'number' && Number.isFinite(usage.outputTokens)
    ? Math.max(0, Math.trunc(usage.outputTokens))
    : undefined;
  if (inputTokens === undefined || outputTokens === undefined) return undefined;

  const result = { inputTokens, outputTokens };
  if (typeof usage.totalTokens === 'number' && Number.isFinite(usage.totalTokens)) {
    result.totalTokens = Math.max(0, Math.trunc(usage.totalTokens));
  }
  const cacheRead = usage.cacheReadTokens ?? usage.cachedInputTokens;
  if (typeof cacheRead === 'number' && Number.isFinite(cacheRead)) {
    result.cacheReadTokens = Math.max(0, Math.trunc(cacheRead));
  }
  const reasoning = usage.thinkingTokens ?? usage.reasoningOutputTokens;
  if (typeof reasoning === 'number' && Number.isFinite(reasoning)) {
    result.reasoningTokens = Math.max(0, Math.trunc(reasoning));
  }
  return result;
}

/**
 * Create a canonical DSH `UserMessage` object.
 */
export function createUserMessage(userText, id = `msg_${randomUUID()}`) {
  return {
    id,
    role: 'user',
    source: { kind: 'user' },
    content: [{ type: 'text', text: userText }],
  };
}

/**
 * Build a legal DSH Session step batch to commit inside `agent/pre-step` while
 * `ReactAgent` owns the enclosing `turn/start` and `turn/end` lifecycle.
 *
 * Verified against DSH `0.2.2-rc.5`:
 * - `surfaceOp` MUST be the string `'append'` (object form is reserved for replace).
 * - `AssistantStreamRecord` `text-chunks` requires `dt.length === texts.length - 1` (i.e. `[]` for 1 chunk).
 * - Matches native `step/start -> user/message -> assistant/message -> step/end` order inside the open turn.
 */
export function buildExternalStepEvents({
  turn,
  step = 1,
  userMessage,
  userMessages,
  assistantText,
  executorId,
  model,
  usage,
  interrupted = false,
  now = Date.now(),
}) {
  const normalizedUsers = Array.isArray(userMessages) && userMessages.length > 0
    ? userMessages.filter((m) => m && typeof m === 'object')
    : (userMessage ? [userMessage] : []);

  const events = [
    ['step/start', { turn, step }],
  ];

  for (const msg of normalizedUsers) {
    events.push(['user/message', msg, { surfaceOp: 'append' }]);
  }

  const hasAssistantText = typeof assistantText === 'string' && assistantText.length > 0;
  const dshUsage = toDshTokenUsage(usage);

  if (hasAssistantText) {
    const assistantMessageId = `msg_${randomUUID()}`;
    const assistantData = {
      turn,
      step,
      message: {
        id: assistantMessageId,
        role: 'assistant',
        source: {
          kind: 'model',
          provider: `external:${executorId}`,
          model,
        },
        content: [{ type: 'text', text: assistantText }],
      },
      stream: [
        {
          type: 'text-chunks',
          time0: now,
          index: 0,
          dt: [],
          texts: [assistantText],
        },
      ],
    };
    if (dshUsage) assistantData.usage = dshUsage;
    if (interrupted) assistantData.interrupted = true;

    events.push(['assistant/message', assistantData, { surfaceOp: 'append' }]);
  }

  events.push(['step/end', { turn, step }]);
  return events;
}

/**
 * Resolve the live DSH `Agent` and its workspace `cwd` for `sessionId`.
 *
 * Uses only declared/safe DSH Host interfaces:
 * 1. Already-live `ctx.agents.get(sessionId)`
 * 2. DSH's configured `typert` `'agent'` lookup (which handles cold resume + subagent ownership)
 * 3. Direct cold fallback using `ctx.sessionQuery.observeSession` (disposed via `[Symbol.dispose]()`)
 *    and `ctx.agents.resume({ resumeSessionId })`, returning `disposeHandle` if newly created here.
 */
export async function resolveAgentForSession(ctx, sessionId) {
  let agent = ctx.agents.get(sessionId);
  let disposeHandle = null;

  const agentLookup = typeof ctx.typert?.lookups?.get === 'function'
    ? ctx.typert.lookups.get('agent')
    : undefined;
  if (!agent && typeof agentLookup?.resolve === 'function') {
    try {
      const resolved = await agentLookup.resolve(sessionId);
      if (resolved && resolved.session) {
        agent = resolved;
      }
    } catch (err) {
      // Surface real SessionController domain errors directly; only fall back if lookup isn't configured yet.
      const msg = err instanceof Error ? err.message : String(err);
      if (!/lookup.*not.*(registered|configured)/i.test(msg)) {
        throw err;
      }
    }
  }

  if (!agent && typeof ctx.sessionQuery?.observeSession === 'function' && typeof ctx.agents?.resume === 'function') {
    const observation = await ctx.sessionQuery.observeSession(sessionId);
    if (observation) {
      try {
        if (!observation.header?.cwd) {
          throw new Error(`会话 "${sessionId}" 未绑定工作区目录，无法恢复会话。`);
        }
        const handle = await ctx.agents.resume({ resumeSessionId: sessionId });
        agent = handle.agent;
        disposeHandle = handle.dispose;
      } finally {
        if (typeof observation[Symbol.dispose] === 'function') {
          observation[Symbol.dispose]();
        }
      }
    }
  }

  if (!agent || !agent.session) {
    throw new Error(`无法定位或激活 DSH 会话 "${sessionId}"，请确认该会话已打开并关联工作区。`);
  }

  const workspaceRegistry = typeof ctx.get === 'function' ? ctx.get('workspaceRegistry') : undefined;
  const cwd = agent.session.header?.cwd
    || workspaceRegistry?.workspaceOfSession?.(sessionId)?.path
    || null;

  if (!cwd) {
    if (disposeHandle) {
      await disposeHandle().catch(() => {});
    }
    throw new Error(`会话 "${sessionId}" 未绑定工作区目录，请先在 DSH 中为该会话选择工作区。`);
  }

  return { agent, session: agent.session, cwd, disposeHandle };
}

/**
 * Read current live visible surface turns from a DSH `Session`.
 * Never swallows read errors or substitutes an empty history.
 */
export function readLiveSurfaceTurns(session) {
  return extractVisibleSurfaceTurns(session);
}

/**
 * Commit an external step batch inside an active `ReactAgent` turn.
 * Returns committed `userSeq` and `assistantSeq`.
 */
export async function commitExternalStep(ctx, session, params) {
  const batch = buildExternalStepEvents(params);
  const committed = session.append(batch);
  let userSeq = null;
  let assistantSeq = null;
  for (const ev of committed) {
    if (ev.type === 'user/message') userSeq = ev.seq;
    if (ev.type === 'assistant/message') assistantSeq = ev.seq;
  }
  let flushError = null;
  const sessionPersistence = typeof ctx.get === 'function' ? ctx.get('sessionPersistence') : undefined;
  if (typeof sessionPersistence?.flush === 'function') {
    try {
      await sessionPersistence.flush(session.header?.id ?? session.id);
    } catch (err) {
      flushError = err instanceof Error ? err.message : String(err);
    }
  }
  return { committed, userSeq, assistantSeq, flushError };
}

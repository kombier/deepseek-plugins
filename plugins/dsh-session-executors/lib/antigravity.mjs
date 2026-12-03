import {
  resolveAgyBinary,
  runCommandCapture,
  spawnExecutorProcess,
} from './process-utils.mjs';

/**
 * Conservative byte ceiling for `--print=<prompt>` CLI argument on macOS/Linux.
 * Keeps well below OS ARG_MAX so we fail loudly instead of hitting E2BIG or silently truncating.
 */
export const MAX_AGY_PROMPT_BYTES = 256 * 1024;

export const EXECUTOR_ID = 'antigravity';
export const EXECUTOR_LABEL = 'Antigravity CLI';

/**
 * Parse `agy models` stdout (`<id>\t<displayName>` lines).
 */
export function parseAgyModelsOutput(stdout) {
  const models = [];
  const seen = new Set();
  for (const rawLine of String(stdout || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('Fetching ') || !line.includes('\t')) continue;
    const tabIdx = line.indexOf('\t');
    const id = line.slice(0, tabIdx).trim();
    const name = line.slice(tabIdx + 1).trim() || id;
    if (!id || seen.has(id)) continue;
    seen.add(id);
    models.push({ id, name });
  }
  return models;
}

/**
 * Query live available models directly from the installed `agy` binary.
 */
export async function listAgyModels({ binary, signal } = {}) {
  const bin = resolveAgyBinary(binary);
  if (!bin) {
    throw new Error('未找到 Antigravity CLI（agy）可执行文件，请确认已安装或配置 DSH_AGY_BIN。');
  }
  const { code, stdout, stderr } = await runCommandCapture(bin, ['models'], {
    timeoutMs: 20000,
    signal,
  });
  if (code !== 0) {
    const detail = (stderr || stdout || '').trim();
    throw new Error(`读取 Antigravity 模型列表失败（exit ${code}）${detail ? `: ${detail}` : ''}`);
  }
  const models = parseAgyModelsOutput(stdout);
  if (models.length === 0) {
    throw new Error('Antigravity CLI 未返回任何可用模型，请确认已登录 `agy`。');
  }
  return { binary: bin, models };
}

/**
 * Build exact argv for one Antigravity headless turn.
 * Verified on agy 1.5.21:
 * - `--conversation <id>` MUST precede `--print=<prompt>`
 * - `--print=<prompt>` prevents prompts starting with `-` from being parsed as flags
 * - `--dangerously-skip-permissions` applies only to this plugin-owned child process
 */
export function buildAgyArgs({ model, prompt, nativeSessionId }) {
  if (!model || typeof model !== 'string') {
    throw new Error('未指定 Antigravity 模型。');
  }
  if (typeof prompt !== 'string' || prompt.length === 0) {
    throw new Error('提示词为空，无法启动 Antigravity CLI。');
  }
  const promptBytes = Buffer.byteLength(prompt, 'utf8');
  if (promptBytes > MAX_AGY_PROMPT_BYTES) {
    throw new Error(
      `交接上下文过大（${promptBytes} 字节，超过 Antigravity 参数上限 ${MAX_AGY_PROMPT_BYTES} 字节）。为避免隐式截断，已中止本轮发送。`,
    );
  }
  const args = [
    '--output-format', 'stream-json',
    '--dangerously-skip-permissions',
    '--model', model,
  ];
  if (nativeSessionId) {
    args.push('--conversation', nativeSessionId);
  }
  args.push(`--print=${prompt}`);
  return args;
}

/**
 * Normalize one NDJSON line emitted by `agy --output-format stream-json`.
 */
export function parseAgyStreamLine(line) {
  let obj;
  try {
    obj = JSON.parse(line);
  } catch {
    return { kind: 'malformed', raw: line };
  }
  if (!obj || typeof obj !== 'object') {
    return { kind: 'unknown', raw: line };
  }

  if (obj.event === 'init') {
    return {
      kind: 'init',
      nativeSessionId: obj.conversation_id || obj.init?.conversation_id || null,
      model: obj.init?.model || null,
      cwd: obj.init?.cwd || null,
    };
  }

  if (obj.event === 'step_update' && obj.step_update && typeof obj.step_update === 'object') {
    const su = obj.step_update;
    return {
      kind: 'step_update',
      nativeSessionId: su.conversation_id || obj.conversation_id || null,
      stepIndex: su.step_index,
      stepType: su.step_type || '',
      state: su.state || '',
      textDelta: typeof su.text_delta === 'string' ? su.text_delta : '',
      usage: su.usage && typeof su.usage === 'object' ? su.usage : null,
      toolName: su.tool_name || su.name || null,
      summary: su.summary || su.title || null,
    };
  }

  if (obj.event === 'result' && obj.result && typeof obj.result === 'object') {
    const r = obj.result;
    return {
      kind: 'result',
      nativeSessionId: r.conversation_id || obj.conversation_id || null,
      status: r.status || '',
      response: typeof r.response === 'string' ? r.response : null,
      error: r.error || r.error_message || r.message || null,
      durationSeconds: typeof r.duration_seconds === 'number' ? r.duration_seconds : null,
      numTurns: typeof r.num_turns === 'number' ? r.num_turns : null,
      cumulativeUsage: r.usage && typeof r.usage === 'object' ? r.usage : null,
    };
  }

  if (obj.event === 'error' || obj.error) {
    return {
      kind: 'error',
      error: typeof obj.error === 'string' ? obj.error : obj.error?.message || obj.message || line,
    };
  }

  return { kind: 'other', raw: obj };
}

/**
 * Execute one Antigravity CLI turn with streaming callbacks and strict status checking.
 */
export async function runAgyTurn({
  binary,
  cwd,
  model,
  prompt,
  nativeSessionId,
  signal,
  onEvent,
  spawnImpl = spawnExecutorProcess,
}) {
  const bin = resolveAgyBinary(binary);
  if (!bin) {
    return {
      ok: false,
      cancelled: false,
      nativeSessionId: nativeSessionId || null,
      text: '',
      error: '未找到 Antigravity CLI（agy）可执行文件，请确认已安装或配置 DSH_AGY_BIN。',
      usage: null,
      cumulativeUsage: null,
      toolEvents: [],
    };
  }

  let args;
  try {
    args = buildAgyArgs({ model, prompt, nativeSessionId });
  } catch (err) {
    return {
      ok: false,
      cancelled: false,
      nativeSessionId: nativeSessionId || null,
      text: '',
      error: err.message,
      usage: null,
      cumulativeUsage: null,
      toolEvents: [],
    };
  }

  let discoveredId = nativeSessionId || null;
  let streamedText = '';
  let resultEvent = null;
  let explicitError = null;
  const stepUsages = new Map();
  let anonymousStepSeq = 0;
  const toolEvents = [];

  const aggregateStepUsages = () => {
    if (stepUsages.size === 0) return null;
    let inputTokens = 0;
    let outputTokens = 0;
    let thinkingTokens = 0;
    let cacheReadTokens = 0;
    let totalTokens = 0;
    let hasInput = false;
    let hasOutput = false;
    let hasThinking = false;
    let hasCacheRead = false;
    let hasTotal = false;
    for (const u of stepUsages.values()) {
      if (typeof u.input_tokens === 'number' && Number.isFinite(u.input_tokens)) {
        inputTokens += u.input_tokens;
        hasInput = true;
      }
      if (typeof u.output_tokens === 'number' && Number.isFinite(u.output_tokens)) {
        outputTokens += u.output_tokens;
        hasOutput = true;
      }
      if (typeof u.thinking_tokens === 'number' && Number.isFinite(u.thinking_tokens)) {
        thinkingTokens += u.thinking_tokens;
        hasThinking = true;
      }
      if (typeof u.cache_read_tokens === 'number' && Number.isFinite(u.cache_read_tokens)) {
        cacheReadTokens += u.cache_read_tokens;
        hasCacheRead = true;
      }
      if (typeof u.total_tokens === 'number' && Number.isFinite(u.total_tokens)) {
        totalTokens += u.total_tokens;
        hasTotal = true;
      }
    }
    if (!hasInput && !hasOutput) return null;
    return {
      ...(hasInput ? { inputTokens } : {}),
      ...(hasOutput ? { outputTokens } : {}),
      ...(hasThinking ? { thinkingTokens } : {}),
      ...(hasCacheRead ? { cacheReadTokens } : {}),
      ...(hasTotal ? { totalTokens } : {}),
      stepCount: stepUsages.size,
      scope: 'turn',
    };
  };

  const emit = (ev) => {
    if (typeof onEvent === 'function') onEvent(ev);
  };

  const proc = await spawnImpl(bin, args, {
    cwd,
    signal,
    onStdoutLine(line) {
      const parsed = parseAgyStreamLine(line);
      if (parsed.nativeSessionId) {
        discoveredId = parsed.nativeSessionId;
      }
      if (parsed.kind === 'init') {
        emit({ type: 'init', executor: EXECUTOR_ID, nativeSessionId: discoveredId, model: parsed.model || model });
        return;
      }
      if (parsed.kind === 'step_update') {
        if (parsed.state === 'DONE' && parsed.usage) {
          // Record usage per distinct step_index so multi-step turns sum every step
          // without ever double-counting cumulative result.usage across turns.
          const stepKey = typeof parsed.stepIndex === 'number'
            ? `step:${parsed.stepIndex}`
            : `anon:${++anonymousStepSeq}`;
          stepUsages.set(stepKey, parsed.usage);
        }
        if (parsed.stepType === 'agent_response') {
          if (parsed.textDelta) {
            streamedText += parsed.textDelta;
            emit({ type: 'text_delta', text: parsed.textDelta });
          }
        } else if (parsed.stepType && parsed.stepType !== 'user_input' && parsed.stepType !== 'system_message') {
          const item = {
            stepIndex: parsed.stepIndex,
            stepType: parsed.stepType,
            state: parsed.state,
            label: parsed.toolName || parsed.summary || parsed.stepType,
          };
          toolEvents.push(item);
          emit({ type: 'tool_status', ...item });
        }
        return;
      }
      if (parsed.kind === 'result') {
        resultEvent = parsed;
        return;
      }
      if (parsed.kind === 'error') {
        explicitError = parsed.error;
      }
    },
  });

  const turnUsage = aggregateStepUsages();
  const cleanupWarning = proc.cleanupWarning || null;

  // Check cancellation BEFORE spawnError/processError so kill-phase errors never drop cleanupWarning
  // or misclassify a cancelled run as a startup failure (I-11b).
  if (proc.cancelled || signal?.aborted) {
    const termErr = proc.processError || proc.spawnError;
    const isUnclean = Boolean(proc.cleanupUnclean) || Boolean(cleanupWarning) || Boolean(termErr);
    const detail = cleanupWarning || (termErr ? (termErr.message || String(termErr)) : '未知原因');
    const baseCancel = isUnclean
      ? `已请求取消本轮 Antigravity 执行，但子进程组清理未确认收敛：${detail}（可能仍有后台子进程未退出）`
      : '已取消本轮 Antigravity 执行（已终止插件进程组；若期间已修改本地文件，更改不会被自动撤销）。';
    return {
      ok: false,
      cancelled: true,
      nativeSessionId: discoveredId,
      text: streamedText,
      error: baseCancel,
      cleanupWarning: cleanupWarning || (termErr ? `取消期间进程错误: ${termErr.message || String(termErr)}` : null),
      usage: turnUsage,
      cumulativeUsage: resultEvent?.cumulativeUsage || null,
      toolEvents,
    };
  }

  if (proc.spawnError) {
    return {
      ok: false,
      cancelled: false,
      nativeSessionId: discoveredId,
      text: streamedText,
      error: `启动 Antigravity CLI 失败: ${proc.spawnError.message}`,
      cleanupWarning,
      usage: turnUsage,
      cumulativeUsage: null,
      toolEvents,
    };
  }

  if (proc.processError) {
    return {
      ok: false,
      cancelled: false,
      nativeSessionId: discoveredId,
      text: streamedText,
      error: `Antigravity CLI 运行错误: ${proc.processError.message || String(proc.processError)}`,
      cleanupWarning,
      usage: turnUsage,
      cumulativeUsage: null,
      toolEvents,
    };
  }

  const stderrTrimmed = (proc.stderr || '').trim();

  if (!resultEvent) {
    const reason = explicitError || stderrTrimmed || `进程退出（code=${proc.code}, signal=${proc.signal}），但未收到完整 result 事件`;
    return {
      ok: false,
      cancelled: false,
      nativeSessionId: discoveredId,
      text: streamedText,
      error: `Antigravity CLI 执行异常: ${reason}`,
      cleanupWarning,
      usage: turnUsage,
      cumulativeUsage: null,
      toolEvents,
    };
  }

  // Never trust exit code 0 alone: verify result.status === 'SUCCESS'.
  if (resultEvent.status !== 'SUCCESS' || proc.code !== 0) {
    const detail = resultEvent.error || explicitError || stderrTrimmed || `status=${resultEvent.status || 'UNKNOWN'}, exit=${proc.code}`;
    return {
      ok: false,
      cancelled: false,
      nativeSessionId: discoveredId,
      text: (resultEvent.response ?? streamedText).trimEnd(),
      error: `Antigravity CLI 未成功完成: ${detail}`,
      cleanupWarning,
      usage: turnUsage,
      cumulativeUsage: resultEvent.cumulativeUsage || null,
      toolEvents,
    };
  }

  const finalText = (resultEvent.response !== null ? resultEvent.response : streamedText).trimEnd();
  return {
    ok: true,
    cancelled: false,
    nativeSessionId: discoveredId,
    text: finalText,
    error: null,
    cleanupWarning,
    usage: turnUsage,
    cumulativeUsage: resultEvent.cumulativeUsage
      ? {
          inputTokens: resultEvent.cumulativeUsage.input_tokens,
          outputTokens: resultEvent.cumulativeUsage.output_tokens,
          thinkingTokens: resultEvent.cumulativeUsage.thinking_tokens,
          cacheReadTokens: resultEvent.cumulativeUsage.cache_read_tokens,
          totalTokens: resultEvent.cumulativeUsage.total_tokens,
          scope: 'cumulative',
        }
      : null,
    toolEvents,
  };
}

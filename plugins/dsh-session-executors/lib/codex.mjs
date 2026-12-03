import {
  resolveCodexBinary,
  runCommandCapture,
  spawnExecutorProcess,
} from './process-utils.mjs';

export const EXECUTOR_ID = 'codex';
export const EXECUTOR_LABEL = 'Codex CLI';

/**
 * Parse `codex debug models` JSON output, keeping only models visible in CLI (`visibility === 'list'`).
 */
export function parseCodexModelsOutput(stdout) {
  let parsed;
  try {
    parsed = JSON.parse(String(stdout || ''));
  } catch (err) {
    throw new Error(`解析 Codex 模型目录 JSON 失败: ${err.message}`);
  }
  const rawList = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.models) ? parsed.models : [];
  const models = [];
  const seen = new Set();
  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    if (item.visibility && item.visibility !== 'list') continue;
    const id = String(item.slug || item.id || item.name || '').trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const name = String(item.display_name || item.name || id).trim();
    models.push({ id, name });
  }
  return models;
}

/**
 * Query live available models directly from the installed `codex` binary (`codex debug models`).
 */
export async function listCodexModels({ binary, signal } = {}) {
  const bin = resolveCodexBinary(binary);
  if (!bin) {
    throw new Error('未找到 Codex CLI（codex）可执行文件，请确认已安装或配置 DSH_CODEX_BIN。');
  }
  const { code, stdout, stderr } = await runCommandCapture(bin, ['debug', 'models'], {
    timeoutMs: 15000,
    signal,
  });
  if (code !== 0) {
    const detail = (stderr || stdout || '').trim();
    throw new Error(`读取 Codex 模型列表失败（exit ${code}）${detail ? `: ${detail}` : ''}`);
  }
  const models = parseCodexModelsOutput(stdout);
  if (models.length === 0) {
    throw new Error('Codex CLI 未返回任何可见模型，请确认已登录 `codex`。');
  }
  return { binary: bin, models };
}

/**
 * Build exact argv for one Codex non-interactive turn.
 * Verified on codex-cli 0.173.0:
 * - New session: `codex exec --json --dangerously-bypass-approvals-and-sandbox --skip-git-repo-check -C <cwd> -m <model> -`
 * - Resume:      `codex exec resume <session_id> --json --dangerously-bypass-approvals-and-sandbox --skip-git-repo-check -m <model> -`
 * - Prompt is always delivered via stdin (`-`) without `--ephemeral` so native session IDs remain resumable.
 */
export function buildCodexArgs({ cwd, model, nativeSessionId }) {
  if (!model || typeof model !== 'string') {
    throw new Error('未指定 Codex 模型。');
  }
  if (nativeSessionId) {
    return [
      'exec',
      'resume',
      nativeSessionId,
      '--json',
      '--dangerously-bypass-approvals-and-sandbox',
      '--skip-git-repo-check',
      '-m',
      model,
      '-',
    ];
  }
  const args = [
    'exec',
    '--json',
    '--dangerously-bypass-approvals-and-sandbox',
    '--skip-git-repo-check',
  ];
  if (cwd) {
    args.push('-C', cwd);
  }
  args.push('-m', model, '-');
  return args;
}

/**
 * Normalize one JSONL line emitted by `codex exec --json`.
 */
export function parseCodexStreamLine(line) {
  let obj;
  try {
    obj = JSON.parse(line);
  } catch {
    return { kind: 'malformed', raw: line };
  }
  if (!obj || typeof obj !== 'object') {
    return { kind: 'unknown', raw: line };
  }

  if (obj.type === 'thread.started') {
    return { kind: 'thread_started', nativeSessionId: obj.thread_id || null };
  }
  if (obj.type === 'turn.started') {
    return { kind: 'turn_started' };
  }
  if (obj.type === 'turn.completed') {
    return {
      kind: 'turn_completed',
      usage: obj.usage && typeof obj.usage === 'object' ? obj.usage : null,
    };
  }
  if (obj.type === 'turn.failed' || obj.type === 'error') {
    const msg = typeof obj.error === 'string'
      ? obj.error
      : obj.error?.message || obj.message || line;
    return { kind: 'error', error: msg };
  }
  if ((obj.type === 'item.started' || obj.type === 'item.updated' || obj.type === 'item.completed') && obj.item) {
    const item = obj.item;
    return {
      kind: 'item',
      phase: obj.type,
      itemId: item.id || '',
      itemType: item.type || '',
      text: typeof item.text === 'string' ? item.text : null,
      command: item.command || null,
      tool: item.tool || item.name || null,
      status: item.status || null,
    };
  }
  return { kind: 'other', raw: obj };
}

/**
 * Execute one Codex CLI turn with stdin prompt delivery, streaming callbacks, and strict status checking.
 */
export async function runCodexTurn({
  binary,
  cwd,
  model,
  prompt,
  nativeSessionId,
  signal,
  onEvent,
  spawnImpl = spawnExecutorProcess,
}) {
  const bin = resolveCodexBinary(binary);
  if (!bin) {
    return {
      ok: false,
      cancelled: false,
      nativeSessionId: nativeSessionId || null,
      text: '',
      error: '未找到 Codex CLI（codex）可执行文件，请确认已安装或配置 DSH_CODEX_BIN。',
      usage: null,
      toolEvents: [],
    };
  }
  if (typeof prompt !== 'string' || prompt.length === 0) {
    return {
      ok: false,
      cancelled: false,
      nativeSessionId: nativeSessionId || null,
      text: '',
      error: '提示词为空，无法启动 Codex CLI。',
      usage: null,
      toolEvents: [],
    };
  }

  let args;
  try {
    args = buildCodexArgs({ cwd, model, nativeSessionId });
  } catch (err) {
    return {
      ok: false,
      cancelled: false,
      nativeSessionId: nativeSessionId || null,
      text: '',
      error: err.message,
      usage: null,
      toolEvents: [],
    };
  }

  let discoveredId = nativeSessionId || null;
  let turnCompleted = false;
  let turnUsage = null;
  let explicitError = null;
  const messageById = new Map();
  const messageOrder = [];
  const toolEvents = [];

  const emit = (ev) => {
    if (typeof onEvent === 'function') onEvent(ev);
  };

  const proc = await spawnImpl(bin, args, {
    cwd,
    stdinText: prompt,
    signal,
    onStdoutLine(line) {
      const parsed = parseCodexStreamLine(line);
      if (parsed.kind === 'thread_started') {
        if (parsed.nativeSessionId) discoveredId = parsed.nativeSessionId;
        emit({ type: 'init', executor: EXECUTOR_ID, nativeSessionId: discoveredId, model });
        return;
      }
      if (parsed.kind === 'item') {
        if (parsed.itemType === 'agent_message' && parsed.text !== null) {
          const key = parsed.itemId || `msg_${messageOrder.length}`;
          const prev = messageById.get(key) || '';
          if (!messageById.has(key)) messageOrder.push(key);
          messageById.set(key, parsed.text);
          const delta = parsed.text.startsWith(prev) ? parsed.text.slice(prev.length) : parsed.text;
          if (delta) {
            emit({ type: 'text_delta', text: delta });
          }
        } else if (parsed.itemType && parsed.itemType !== 'reasoning') {
          const item = {
            itemId: parsed.itemId,
            stepType: parsed.itemType,
            state: parsed.phase,
            label: parsed.command || parsed.tool || parsed.itemType,
          };
          toolEvents.push(item);
          emit({ type: 'tool_status', ...item });
        }
        return;
      }
      if (parsed.kind === 'turn_completed') {
        turnCompleted = true;
        if (parsed.usage) {
          turnUsage = {
            inputTokens: parsed.usage.input_tokens,
            cachedInputTokens: parsed.usage.cached_input_tokens,
            outputTokens: parsed.usage.output_tokens,
            reasoningOutputTokens: parsed.usage.reasoning_output_tokens,
            scope: 'turn',
          };
        }
        return;
      }
      if (parsed.kind === 'error') {
        explicitError = parsed.error;
      }
    },
  });

  const assembleText = () => messageOrder
    .map((id) => messageById.get(id) || '')
    .filter((t) => t.length > 0)
    .join('\n\n')
    .trimEnd();

  const cleanupWarning = proc.cleanupWarning || null;

  // Check cancellation BEFORE spawnError/processError so kill-phase errors never drop cleanupWarning
  // or misclassify a cancelled run as a startup failure (I-11b).
  if (proc.cancelled || signal?.aborted) {
    const termErr = proc.processError || proc.spawnError;
    const isUnclean = Boolean(proc.cleanupUnclean) || Boolean(cleanupWarning) || Boolean(termErr);
    const detail = cleanupWarning || (termErr ? (termErr.message || String(termErr)) : '未知原因');
    const baseCancel = isUnclean
      ? `已请求取消本轮 Codex 执行，但子进程组清理未确认收敛：${detail}（可能仍有后台子进程未退出）`
      : '已取消本轮 Codex 执行（已终止插件进程组；若期间已修改本地文件，更改不会被自动撤销）。';
    return {
      ok: false,
      cancelled: true,
      nativeSessionId: discoveredId,
      text: assembleText(),
      error: baseCancel,
      cleanupWarning: cleanupWarning || (termErr ? `取消期间进程错误: ${termErr.message || String(termErr)}` : null),
      usage: turnUsage,
      toolEvents,
    };
  }

  if (proc.spawnError) {
    return {
      ok: false,
      cancelled: false,
      nativeSessionId: discoveredId,
      text: assembleText(),
      error: `启动 Codex CLI 失败: ${proc.spawnError.message}`,
      cleanupWarning,
      usage: turnUsage,
      toolEvents,
    };
  }

  if (proc.processError) {
    return {
      ok: false,
      cancelled: false,
      nativeSessionId: discoveredId,
      text: assembleText(),
      error: `Codex CLI 运行错误: ${proc.processError.message || String(proc.processError)}`,
      cleanupWarning,
      usage: turnUsage,
      toolEvents,
    };
  }

  const stderrTrimmed = (proc.stderr || '').trim();

  if (explicitError || !turnCompleted || proc.code !== 0) {
    const detail = explicitError || stderrTrimmed || (
      !turnCompleted
        ? `进程退出（code=${proc.code}, signal=${proc.signal}），未收到 turn.completed 事件`
        : `exit=${proc.code}`
    );
    return {
      ok: false,
      cancelled: false,
      nativeSessionId: discoveredId,
      text: assembleText(),
      error: `Codex CLI 未成功完成: ${detail}`,
      cleanupWarning,
      usage: turnUsage,
      toolEvents,
    };
  }

  return {
    ok: true,
    cancelled: false,
    nativeSessionId: discoveredId,
    text: assembleText(),
    error: null,
    cleanupWarning,
    usage: turnUsage,
    toolEvents,
  };
}

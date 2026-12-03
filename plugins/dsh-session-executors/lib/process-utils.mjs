import { accessSync, constants as fsConstants } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { StringDecoder } from 'node:string_decoder';

function isExecutable(filePath) {
  if (!filePath || typeof filePath !== 'string') return false;
  try {
    accessSync(filePath, fsConstants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function searchPath(commandName, envPath = process.env.PATH || '') {
  for (const dir of envPath.split(path.delimiter)) {
    if (!dir) continue;
    const candidate = path.join(dir, commandName);
    if (isExecutable(candidate)) return candidate;
  }
  return null;
}

/**
 * Resolve an executable path without invoking a shell.
 */
export function resolveBinary(commandName, { explicitPath, envVar, extraCandidates = [] } = {}) {
  const candidates = [
    explicitPath,
    envVar ? process.env[envVar] : undefined,
    searchPath(commandName),
    ...extraCandidates,
  ];
  for (const candidate of candidates) {
    if (isExecutable(candidate)) return candidate;
  }
  return null;
}

export function resolveAgyBinary(explicitPath) {
  const home = os.homedir();
  return resolveBinary('agy', {
    explicitPath,
    envVar: 'DSH_AGY_BIN',
    extraCandidates: [
      path.join(home, '.local', 'share', 'magpie-agy-cli', 'agy'),
      path.join(home, '.local', 'bin', 'agy'),
      '/opt/homebrew/bin/agy',
      '/usr/local/bin/agy',
    ],
  });
}

export function resolveCodexBinary(explicitPath) {
  const home = os.homedir();
  return resolveBinary('codex', {
    explicitPath,
    envVar: 'DSH_CODEX_BIN',
    extraCandidates: [
      '/opt/homebrew/bin/codex',
      '/usr/local/bin/codex',
      path.join(home, '.local', 'bin', 'codex'),
    ],
  });
}

/**
 * Create an incremental UTF-8 line splitter safe across arbitrary multi-byte Buffer chunk boundaries.
 */
export function createLineSplitter(onLine) {
  const decoder = new StringDecoder('utf8');
  let buffer = '';

  const drainLines = () => {
    let idx = buffer.indexOf('\n');
    while (idx !== -1) {
      const line = buffer.slice(0, idx).replace(/\r$/, '');
      buffer = buffer.slice(idx + 1);
      if (line.trim().length > 0) onLine(line);
      idx = buffer.indexOf('\n');
    }
  };

  return {
    push(chunk) {
      if (typeof chunk === 'string') {
        buffer += chunk;
      } else if (Buffer.isBuffer(chunk) || chunk instanceof Uint8Array) {
        buffer += decoder.write(Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength));
      } else if (chunk != null) {
        buffer += String(chunk);
      }
      drainLines();
    },
    flush() {
      const tail = decoder.end();
      if (tail) buffer += tail;
      drainLines();
      const line = buffer.replace(/\r$/, '');
      buffer = '';
      if (line.trim().length > 0) onLine(line);
    },
  };
}

/**
 * Probe whether a POSIX process group owned by this plugin still has any live members.
 */
function isProcessGroupAlive(pgid, killFn = process.kill) {
  if (process.platform === 'win32' || typeof pgid !== 'number' || pgid <= 0) {
    return false;
  }
  try {
    killFn(-pgid, 0);
    return true;
  } catch (err) {
    if (err && err.code === 'ESRCH') return false;
    // EPERM means the group exists even if signalling is restricted.
    return Boolean(err && err.code === 'EPERM');
  }
}

/**
 * Terminate ONLY the process group owned by this plugin-spawned child.
 * Continues tracking the owned POSIX process group even if the leader exits early
 * so lingering child tools are cleaned up before resolving.
 */
export function killOwnedProcessTree(child, graceMs = 1500, { killFn = process.kill, pollMs = 50 } = {}) {
  if (!child) return Promise.resolve({ clean: true, pgid: null, reason: null });

  const usePosixGroup = process.platform !== 'win32' && typeof child.pid === 'number' && child.pid > 0;
  const pgid = usePosixGroup ? child.pid : null;

  const leaderExited = () => child.exitCode !== null || child.signalCode !== null;
  const groupGone = () => (pgid === null ? leaderExited() : !isProcessGroupAlive(pgid, killFn));

  if (groupGone()) {
    return Promise.resolve({ clean: true, pgid, reason: null });
  }

  return new Promise((resolve) => {
    let settled = false;
    let graceTimer = null;
    let hardTimer = null;
    let pollTimer = null;
    let lastSignalError = null;

    const cleanup = () => {
      if (graceTimer !== null) {
        clearTimeout(graceTimer);
        graceTimer = null;
      }
      if (hardTimer !== null) {
        clearTimeout(hardTimer);
        hardTimer = null;
      }
      if (pollTimer !== null) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
      if (typeof child.removeListener === 'function') {
        child.removeListener('exit', onLeaderEvent);
        child.removeListener('close', onLeaderEvent);
      }
    };

    const finish = (outcome = { clean: true, pgid, reason: null }) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(outcome);
    };

    const checkDone = () => {
      if (settled) return;
      if (groupGone()) {
        finish({ clean: true, pgid, reason: null });
      }
    };

    const onLeaderEvent = () => {
      // Do NOT cancel group cleanup solely because the leader exited; verify the owned PGID is gone.
      checkDone();
    };

    const sendSignal = (sig) => {
      if (pgid !== null) {
        try {
          killFn(-pgid, sig);
          return true;
        } catch (err) {
          if (err && err.code === 'ESRCH') {
            checkDone();
            return false;
          }
          lastSignalError = err;
        }
      }
      try {
        if (typeof child.kill === 'function') {
          child.kill(sig);
          return true;
        }
      } catch (err) {
        if (err && err.code === 'ESRCH') {
          checkDone();
          return false;
        }
        lastSignalError = err;
      }
      return false;
    };

    if (typeof child.once === 'function') {
      child.once('exit', onLeaderEvent);
      child.once('close', onLeaderEvent);
    }

    // Initialize timers BEFORE sending signals so synchronous ESRCH never hits TDZ.
    graceTimer = setTimeout(() => {
      if (settled) return;
      if (groupGone()) {
        finish({ clean: true, pgid, reason: null });
        return;
      }
      sendSignal('SIGKILL');
      hardTimer = setTimeout(() => {
        if (groupGone()) {
          finish({ clean: true, pgid, reason: null });
        } else {
          const detail = lastSignalError
            ? `终止插件进程组 ${pgid ?? child.pid} 失败: ${lastSignalError.message || lastSignalError.code}`
            : `已发送 SIGTERM/SIGKILL，但插件进程组 ${pgid ?? child.pid} 在硬超时后仍未确认退出`;
          finish({ clean: false, pgid, reason: detail });
        }
      }, Math.max(300, pollMs * 10));
    }, graceMs);

    pollTimer = setInterval(checkDone, pollMs);

    sendSignal('SIGTERM');
    checkDone();
  });
}

/**
 * Run a short read-only CLI command (e.g. model listing) without shell interpolation.
 */
export function runCommandCapture(binary, args, { cwd, timeoutMs = 15000, signal, env } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('Command aborted before launch'));
      return;
    }
    const child = spawn(binary, args, {
      cwd,
      shell: false,
      detached: process.platform !== 'win32',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: env || process.env,
    });

    const stdoutChunks = [];
    const stderrChunks = [];
    let settled = false;
    let timedOut = false;
    let timer = null;

    const cleanup = () => {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      if (signal) signal.removeEventListener('abort', onAbort);
    };

    const safeKill = () => {
      killOwnedProcessTree(child).catch(() => {});
    };

    const onAbort = () => {
      safeKill();
    };
    if (signal) signal.addEventListener('abort', onAbort, { once: true });

    timer = setTimeout(() => {
      timedOut = true;
      safeKill();
    }, timeoutMs);
    timer.unref?.();

    child.stdout.on('data', (chunk) => stdoutChunks.push(chunk));
    child.stderr.on('data', (chunk) => stderrChunks.push(chunk));

    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    });

    child.on('close', (code, sig) => {
      if (settled) return;
      settled = true;
      cleanup();
      const stdout = Buffer.concat(stdoutChunks).toString('utf8');
      const stderr = Buffer.concat(stderrChunks).toString('utf8');
      if (timedOut) {
        reject(new Error(`Command timed out after ${timeoutMs}ms: ${path.basename(binary)} ${args.join(' ')}`));
        return;
      }
      if (signal?.aborted) {
        reject(new Error('Command aborted'));
        return;
      }
      resolve({ code, signal: sig, stdout, stderr });
    });
  });
}

/**
 * Spawn an external CLI executor safely with process-group ownership and abort wiring.
 */
export function spawnExecutorProcess(
  binary,
  args,
  {
    cwd,
    env,
    stdinText,
    signal,
    onStdoutLine,
    onStderrChunk,
    spawnFn = spawn,
    killFn = process.kill,
    graceMs = 1500,
    pollMs = 50,
    closeGraceMs = 150,
  },
) {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve({
        code: null,
        signal: 'ABORT',
        cancelled: true,
        spawnError: null,
        processError: null,
        stderr: '',
        cleanupUnclean: false,
        cleanupWarning: null,
      });
      return;
    }

    const child = spawnFn(binary, args, {
      cwd,
      shell: false,
      detached: process.platform !== 'win32',
      stdio: ['pipe', 'pipe', 'pipe'],
      env: env || process.env,
    });

    const splitter = createLineSplitter((line) => {
      if (onStdoutLine) onStdoutLine(line);
    });
    const stderrDecoder = new StringDecoder('utf8');

    let stderr = '';
    const MAX_STDERR_CHARS = 32 * 1024;
    let spawned = typeof child.pid === 'number' && child.pid > 0;
    let cancelled = false;
    let settled = false;
    let killPromise = null;
    let closeGraceTimer = null;

    const appendStderr = (text) => {
      if (!text) return;
      if (stderr.length < MAX_STDERR_CHARS) {
        stderr += text.slice(0, MAX_STDERR_CHARS - stderr.length);
      }
      if (onStderrChunk) onStderrChunk(text);
    };

    const onSpawn = () => {
      spawned = true;
    };
    if (typeof child.once === 'function') {
      child.once('spawn', onSpawn);
    }

    const onStdoutData = (chunk) => splitter.push(chunk);
    const onStderrData = (chunk) => {
      appendStderr(stderrDecoder.write(chunk));
    };

    const detachChild = ({ destroyPipes = false } = {}) => {
      if (closeGraceTimer !== null) {
        clearTimeout(closeGraceTimer);
        closeGraceTimer = null;
      }
      child.stdout?.removeListener?.('data', onStdoutData);
      child.stderr?.removeListener?.('data', onStderrData);
      child.removeListener?.('spawn', onSpawn);
      child.removeListener?.('close', onChildClose);
      // Keep a silent post-settlement error listener so late ChildProcess errors never trigger uncaughtException.
      child.removeListener?.('error', onChildError);
      child.on?.('error', () => {});
      if (destroyPipes) {
        child.stdout?.destroy?.();
        child.stderr?.destroy?.();
        child.stdin?.destroy?.();
        child.unref?.();
      }
    };

    const finalize = async (result, precomputedCleanup = null, { forceDetach = false } = {}) => {
      if (settled) return;
      settled = true;
      if (signal) signal.removeEventListener('abort', onAbort);
      detachChild({ destroyPipes: forceDetach });

      let cleanupOutcome = precomputedCleanup || { clean: true, pgid: child.pid ?? null, reason: null };
      if (!precomputedCleanup) {
        if (killPromise) {
          cleanupOutcome = (await killPromise) || cleanupOutcome;
        } else if (cancelled && process.platform !== 'win32' && typeof child.pid === 'number' && child.pid > 0) {
          cleanupOutcome = await killOwnedProcessTree(child, graceMs, { killFn, pollMs }).catch((err) => ({
            clean: false,
            pgid: child.pid ?? null,
            reason: err instanceof Error ? err.message : String(err),
          }));
        }
      }

      const cleanupUnclean = cleanupOutcome.clean === false
        || (Boolean(result.cancelled) && Boolean(result.processError));
      const cleanupWarning = cleanupOutcome.clean === false
        ? cleanupOutcome.reason
        : (result.cancelled && result.processError
          ? `取消期间子进程信号/控制错误: ${result.processError.message || String(result.processError)}`
          : null);

      resolve({
        ...result,
        cleanupUnclean,
        cleanupWarning,
      });
    };

    const onAbort = () => {
      cancelled = true;
      killPromise = killOwnedProcessTree(child, graceMs, { killFn, pollMs }).catch((err) => ({
        clean: false,
        pgid: child.pid ?? null,
        reason: err instanceof Error ? err.message : String(err),
      }));
      void killPromise.then((outcome) => {
        if (settled) return;
        if (outcome && outcome.clean === false) {
          // Bounded cleanup finished without confirming group exit: settle immediately with warning
          // instead of waiting indefinitely for a `close` event that may never arrive (I-11a).
          splitter.flush();
          appendStderr(stderrDecoder.end());
          void finalize(
            {
              code: child.exitCode ?? null,
              signal: child.signalCode ?? null,
              cancelled: true,
              spawnError: null,
              processError: null,
              stderr,
            },
            outcome,
            { forceDetach: true },
          );
          return;
        }
        // Even if PGID exited cleanly, bound waiting for `close` in case an inherited FD lingers.
        closeGraceTimer = setTimeout(() => {
          if (settled) return;
          splitter.flush();
          appendStderr(stderrDecoder.end());
          void finalize(
            {
              code: child.exitCode ?? null,
              signal: child.signalCode ?? null,
              cancelled: true,
              spawnError: null,
              processError: null,
              stderr,
            },
            outcome,
            { forceDetach: true },
          );
        }, closeGraceMs);
        closeGraceTimer.unref?.();
      });
    };

    if (signal) {
      if (signal.aborted) {
        onAbort();
      } else {
        signal.addEventListener('abort', onAbort, { once: true });
      }
    }

    const onChildError = (err) => {
      appendStderr(stderrDecoder.end());
      // Distinguish true startup error (before spawn & not cancelled) from runtime/termination signal errors (I-11b).
      const isStartupError = !spawned && !cancelled;
      void finalize({
        code: child.exitCode ?? null,
        signal: child.signalCode ?? null,
        cancelled,
        spawnError: isStartupError ? err : null,
        processError: isStartupError ? null : err,
        stderr,
      });
    };

    const onChildClose = (code, sig) => {
      splitter.flush();
      appendStderr(stderrDecoder.end());
      void finalize({
        code,
        signal: sig,
        cancelled,
        spawnError: null,
        processError: null,
        stderr,
      });
    };

    child.stdout?.on?.('data', onStdoutData);
    child.stderr?.on?.('data', onStderrData);
    child.on('error', onChildError);
    child.on('close', onChildClose);

    child.stdin?.on?.('error', () => {
      // Ignore EPIPE when child exits before consuming stdin; close handler reports true cause.
    });
    if (child.stdin) {
      if (typeof stdinText === 'string') {
        child.stdin.end(stdinText, 'utf8');
      } else {
        child.stdin.end();
      }
    }
  });
}

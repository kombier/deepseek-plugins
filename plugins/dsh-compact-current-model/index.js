import { BasicCompactionEngine } from '@deepseek-ai/dsh-compaction-basic';
import { ManualCompactionError } from '@deepseek-ai/dsh-compaction';

/**
 * rc.5-only routing adapter over the native compaction backend.
 * Keep the native prompt, token policy, transaction, and event recording intact.
 */
export default class CurrentModelCompaction extends BasicCompactionEngine {
  async summarize(input, agent, signal) {
    signal?.throwIfAborted();
    // current() includes a pending UI selection, even before its first response.
    // Snapshot once: a selection changed during streaming affects the next call.
    const selected = agent.model.current();
    if (!selected?.provider || !selected.model) {
      throw new Error('Compaction requires a currently selected session provider and model.');
    }
    const route = {
      summarizationProvider: selected.provider,
      summarizationModel: selected.model,
    };
    // The native method selects per-model settings using the old request header.
    // Override BOTH layers or an old model policy can redirect the summary back.
    // Each invocation gets its own facade; never mutate the shared engine config.
    const facade = Object.create(this, {
      config: {
        value: {
          ...this.config,
          ...route,
          modelPolicies: this.config.modelPolicies.map(policy => ({ ...policy, ...route })),
        },
      },
    });
    try {
      return await super.summarize.call(facade, input, agent, signal);
    } catch (error) {
      signal?.throwIfAborted();
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(
        `Compaction using ${selected.provider}/${selected.model} failed: ${message}`,
        { cause: error },
      );
    }
  }

  async compactNow(agent, signal, sourceCommandId) {
    try {
      return await super.compactNow(agent, signal, sourceCommandId);
    } catch (error) {
      // The stock /compact command hides all ManualCompactionError('summary')
      // causes. Its command runner DOES display ordinary Error.message. Unwrap
      // only this presentation case, after the native transaction has closed.
      // Cancellation, busy, changed, commit, and persistence stay native.
      signal.throwIfAborted();
      if (!(error instanceof ManualCompactionError) || error.code !== 'summary') throw error;
      const cause = error.cause;
      const message = cause instanceof Error ? cause.message : error.message;
      throw new Error(`Compaction failed: ${message}`, { cause: error });
    }
  }
}

import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import plugin from './package.json' with { type: 'json' };

export const name = 'compact-current-model';
const ownerKey = Symbol.for('@local/dsh-compact-current-model/owner');

/** Resolve the RUNNING installation, never install another copy of core. */
async function hostModules() {
  const install = process.env.DSH_INSTALL_DIR;
  const anchor = install
    ? join(install, 'package.json')
    : process.versions.electron && process.resourcesPath
      ? join(process.resourcesPath, 'app.asar', 'dsh', 'node_modules', '@deepseek-ai', 'dsh', 'package.json')
      : undefined;
  if (!anchor) throw new Error('Cannot locate this DSH installation; DSH_INSTALL_DIR or packaged Desktop is required.');
  const require = createRequire(anchor);
  const manifest = require(anchor);
  if (manifest.name !== '@deepseek-ai/dsh' || manifest.version !== plugin.engines.dsh) {
    throw new Error(`Current-model compaction only supports DSH ${plugin.engines.dsh}.`);
  }
  return Promise.all(['dsh-compaction-basic', 'dsh-compaction', 'dsh-llm'].map(id =>
    import(pathToFileURL(require.resolve(`@deepseek-ai/${id}`)).href)));
}

/**
 * Presets own isolated backend instances. A reversible prototype patch
 * covers existing and future instances without rewriting their configuration.
 */
export async function apply(ctx) {
  const [{ BasicCompactionEngine }, { ManualCompactionError }, { LlmError }] = await hostModules();
  ctx.effect(() => {
    const prototype = BasicCompactionEngine.prototype;
    if (Object.hasOwn(prototype, ownerKey)) {
      throw new Error('Current-model compaction is already active; disable its previous instance before enabling it again.');
    }
    const nativeSummarize = prototype.summarize;
    const nativeCompactNow = prototype.compactNow;
    const owner = Symbol(name);

    async function summarize(input, agent, signal) {
      signal?.throwIfAborted();
      // Includes a pending UI choice. Snapshot once per summary invocation.
      const selected = agent.model.current();
      if (!selected?.provider || !selected.model) {
        throw new Error('Compaction requires a currently selected session provider and model.');
      }
      const route = {
        summarizationProvider: selected.provider,
        summarizationModel: selected.model,
      };
      // Native policy lookup prefers the last model that answered. Override
      // both layers so an old per-model target cannot redirect this call back.
      // The facade belongs only to this invocation, never to the shared service.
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
        return await nativeSummarize.call(facade, input, agent, signal);
      } catch (error) {
        signal?.throwIfAborted();
        // Preserve typed failures and recovery payloads, especially
        // IMAGE_OFFLOAD_REQUIRED consumed by native compaction/summary-error.
        if (error instanceof LlmError) throw error;
        const message = error instanceof Error ? error.message : String(error);
        throw new Error(
          `Compaction using ${selected.provider}/${selected.model} failed: ${message}`,
          { cause: error },
        );
      }
    }

    async function compactNow(agent, signal, sourceCommandId) {
      try {
        return await nativeCompactNow.call(this, agent, signal, sourceCommandId);
      } catch (error) {
        // The stock /compact hides summary causes; ordinary Error.message is
        // recorded verbatim by its command runner. Unwrap only AFTER closure.
        // Cancellation and busy/changed/commit/persistence stay native.
        signal.throwIfAborted();
        if (!(error instanceof ManualCompactionError) || error.code !== 'summary') throw error;
        const cause = error.cause;
        const message = cause instanceof Error ? cause.message : error.message;
        throw new Error(`Compaction failed: ${message}`, { cause: error });
      }
    }

    Object.defineProperty(prototype, ownerKey, { value: owner, configurable: true });
    prototype.summarize = summarize;
    prototype.compactNow = compactNow;
    return () => {
      if (prototype.summarize === summarize) prototype.summarize = nativeSummarize;
      if (prototype.compactNow === compactNow) prototype.compactNow = nativeCompactNow;
      if (prototype[ownerKey] === owner) delete prototype[ownerKey];
    };
  }, 'current-model compaction routing');
}

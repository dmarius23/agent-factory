import { configurationOf } from './read-project.js';
import { run } from './run.js';
import type { RunEnvironment } from './run.js';
import { progressLine } from './freshness-lines.js';
import { createSourceRegistry } from './source-registry.js';
import type { ReadContext, SourceRegistry, StoreName } from './source-registry.js';
import type { ProjectConfiguration } from '../conventions/index.js';

type Output = Parameters<typeof run>[1];

/**
 * Runs `agent-factory <args>` like `run`, for stores that have to wait for their system, such as
 * Jira. It reads the sources that were registered with `registerAsync` for the kinds the Project
 * configuration names, and then runs the command on what they read.
 */
export async function runAsync(
  args: readonly string[],
  output: Output,
  environment: RunEnvironment = {},
): Promise<number> {
  const configuration = args.includes('--sample') ? undefined : configurationOf(environment);
  // A load that fits one page prints nothing: progress is for a first load that takes a while.
  let reporting = false;
  const context: ReadContext = {
    onProgress: (progress) => {
      if (progress.finished === true && !reporting) return;
      reporting = true;
      output.printError(progressLine(progress));
    },
  };
  const registry = await resolveSources(configuration, environment, context);
  return run(args, output, { ...environment, sources: registry });
}

/**
 * The registry of the sources that read the stores the Project configuration names, with the ones
 * that have to wait for their system (such as Jira) already waited for.
 */
export async function resolveSources(
  configuration: ProjectConfiguration | undefined,
  environment: RunEnvironment,
  context: ReadContext = {},
): Promise<SourceRegistry> {
  const registry = createSourceRegistry();
  const kinds: [StoreName, string | undefined][] = [
    ['tracker', configuration?.tracker?.kind],
    ['spec-store', configuration?.specStore?.kind],
    ['code', configuration?.code?.gitHost],
  ];
  for (const [store, kind] of kinds) {
    if (kind === undefined || configuration === undefined) continue;
    const waiting = environment.sources?.findAsync(store, kind);
    if (waiting !== undefined) {
      const reading = await waiting(configuration, context).catch(() => ({
        unavailable:
          'its source failed unexpectedly. Run the tool again, and report it if it happens again.',
      }));
      registry.register(store, kind, () => reading);
      continue;
    }
    const ready = environment.sources?.find(store, kind);
    if (ready !== undefined) registry.register(store, kind, ready);
  }
  return registry;
}

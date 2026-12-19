import type { ProjectSnapshot } from '../../core/index.js';
import { snapshotWithDrift } from '../../cli/drift-view.js';
import type { ProjectRead } from '../../cli/read-project.js';

/** What the Snapshot operation answers to the page. */
export type SnapshotAnswer =
  | {
      ok: true;
      /** The version of the package, which is also the version of the command-line tool. */
      version: string;
      snapshot: ProjectSnapshot;
      driftSetUp: boolean;
      warnings: string[];
    }
  | {
      ok: false;
      version: string;
      /** What is wrong and what to do about it, as the command-line tool says it. */
      lines: string[];
    };

/** The Snapshot operation: the current project snapshot, built with `core` from what `stores` read. */
export async function snapshotOperation(options: {
  read: () => Promise<ProjectRead>;
  version: string;
  now: Date;
}): Promise<SnapshotAnswer> {
  const { version } = options;
  const projectRead = await options.read();
  if (!projectRead.ok) return { ok: false, version, lines: projectRead.lines };
  const built = snapshotWithDrift(projectRead, options.now);
  if ('error' in built) return { ok: false, version, lines: [built.error] };
  return {
    ok: true,
    version,
    snapshot: built.snapshot,
    driftSetUp: built.drift.setUp,
    warnings: projectRead.warnings,
  };
}

import { sampleProject } from '../../core/index.js';
import type { InventedProject } from '../../core/index.js';
import { configurationOf, readProject } from '../../cli/read-project.js';
import type { ProjectRead } from '../../cli/read-project.js';
import { resolveSources } from '../../cli/run-async.js';
import type { RunEnvironment } from '../../cli/run.js';

/** Reads the project: the sample project that ships with the package, or the stores of the Project configuration. */
export function projectReader(options: {
  sample: boolean;
  environment: RunEnvironment;
  /** The project that the sample option shows. Without it, the sample project that ships with the package. */
  sampleProject?: InventedProject;
}): () => Promise<ProjectRead> {
  const { sample, environment } = options;
  return async () => {
    if (sample) {
      return {
        ok: true,
        ...(options.sampleProject ?? sampleProject()),
        warnings: [],
        configurationProblems: [],
      };
    }
    const sources = await resolveSources(configurationOf(environment), environment);
    return readProject({ ...environment, sources });
  };
}

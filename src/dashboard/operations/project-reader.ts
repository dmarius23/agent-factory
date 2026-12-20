import { sampleProject } from '../../core/index.js';
import type { InventedProject } from '../../core/index.js';
import { configurationOf, readProject } from '../../cli/read-project.js';
import type { ProjectRead } from '../../cli/read-project.js';
import { resolveSources } from '../../cli/run-async.js';
import type { RunEnvironment } from '../../cli/run.js';
import type { ReadContext } from '../../cli/source-registry.js';

/** Reads the project: the sample project that ships with the package, or the stores of the Project configuration. */
export function projectReader(options: {
  sample: boolean;
  environment: RunEnvironment;
  /** The project that the sample option shows. Without it, the sample project that ships with the package. */
  sampleProject?: InventedProject;
}): (context?: ReadContext) => Promise<ProjectRead> {
  const { sample, environment } = options;
  return async (context) => {
    if (sample) {
      return {
        ok: true,
        ...(options.sampleProject ?? sampleProject()),
        warnings: [],
        configurationProblems: [],
      };
    }
    const sources = await resolveSources(configurationOf(environment), environment, context);
    return readProject({ ...environment, sources });
  };
}

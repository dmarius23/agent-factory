import type { ConfigurationProblem } from '../conventions/index.js';
import { coverageReport, coverageReportLines } from './coverage-report.js';
import type { CoverageReport } from './coverage-report.js';
import { driftLines, findingAsProblem } from './drift-lines.js';
import { snapshotWithDrift } from './drift-view.js';
import type { DriftView } from './drift-view.js';
import type { MissingSource, ProjectRead } from './read-project.js';

/** A problem as `check` lists it, wherever it was found. */
interface ListedProblem {
  severity: 'error' | 'warning';
  /** What it is about: an ID, a short name, or the file of the Project configuration. */
  artifact?: string;
  message: string;
  link?: string;
}

/**
 * Runs `agent-factory check`: lists every problem of the project, those of the Project
 * configuration first, then those of the project snapshot, errors before warnings. Returns 0 when
 * there is no error, 1 when there is at least one, and 2 when the tool could not run.
 */
export function checkProject(
  options: {
    projectRead: ProjectRead;
    sample: boolean;
    json: boolean;
    now: Date;
    range?: string;
  },
  output: { print: (line: string) => void; printError: (line: string) => void },
): number {
  const { projectRead, sample, json, now, range } = options;
  let problems: ListedProblem[];
  let coverage: CoverageReport | undefined;
  let drift: DriftView | undefined;
  if (!projectRead.ok) {
    const ofConfiguration = projectRead.configurationProblems ?? [];
    const { missingSources } = projectRead;
    if (missingSources !== undefined) {
      return listWithoutSources(ofConfiguration, missingSources, json, output);
    }
    if (ofConfiguration.length === 0) {
      projectRead.lines.forEach(output.printError);
      return 2;
    }
    problems = ofConfiguration.map(withFileAsArtifact);
  } else {
    const built = snapshotWithDrift(projectRead, now, range);
    if ('error' in built) {
      output.printError(built.error);
      return 2;
    }
    const { snapshot } = built;
    drift = built.drift;
    problems = [
      ...projectRead.configurationProblems.map(withFileAsArtifact),
      ...snapshot.problems,
      ...(drift.setUp ? drift.findings.map(findingAsProblem) : []),
    ];
    coverage = coverageReport(snapshot);
  }
  const listed = errorsFirst(problems);
  const errors = listed.filter(({ severity }) => severity === 'error').length;
  const warnings = listed.length - errors;
  if (json) {
    output.print(
      JSON.stringify(
        {
          errors,
          warnings,
          problems: listed,
          ...(coverage === undefined ? {} : { coverage }),
          ...(drift === undefined ? {} : { drift }),
        },
        null,
        2,
      ),
    );
  } else {
    if (sample) output.print('Sample project: invented data that ships with agent-factory.');
    if (listed.length === 0) output.print('No problems.');
    listed.forEach((problem) => output.print(line(problem)));
    if (listed.length > 0)
      output.print(`${count(errors, 'error')}, ${count(warnings, 'warning')}.`);
    if (coverage !== undefined) coverageReportLines(coverage).forEach(output.print);
    if (drift !== undefined) driftLines(drift).forEach(output.print);
  }
  return errors > 0 ? 1 : 0;
}

/**
 * The Project configuration is valid but some stores have no source: lists the warnings of the
 * configuration, says it is valid, then names each store without a source. Exits with 2, because
 * the project itself could not be checked.
 */
function listWithoutSources(
  ofConfiguration: readonly ConfigurationProblem[],
  missingSources: readonly MissingSource[],
  json: boolean,
  output: { print: (line: string) => void },
): number {
  const warnings = errorsFirst(ofConfiguration.map(withFileAsArtifact));
  if (json) {
    output.print(
      JSON.stringify(
        {
          errors: 0,
          warnings: warnings.length,
          problems: warnings,
          missingSources: missingSources.map(({ store, kind }) => ({ store, kind })),
        },
        null,
        2,
      ),
    );
  } else {
    warnings.forEach((problem) => output.print(line(problem)));
    output.print('The Project configuration is valid.');
    output.print('This version of agent-factory has no source for:');
    missingSources.forEach(({ named }) => output.print(`  ${named}`));
  }
  return 2;
}

function line({ severity, artifact, message, link }: ListedProblem): string {
  const where = artifact === undefined ? '' : `${artifact}: `;
  return `${severity}: ${where}${message}${link === undefined ? '' : ` (${link})`}`;
}

function count(n: number, noun: string): string {
  return `${n} ${noun}${n === 1 ? '' : 's'}`;
}

/** The errors, then the warnings, each in the order given. */
function errorsFirst<T extends { severity: 'error' | 'warning' }>(problems: readonly T[]): T[] {
  return [
    ...problems.filter(({ severity }) => severity === 'error'),
    ...problems.filter(({ severity }) => severity === 'warning'),
  ];
}

/** A problem of the Project configuration is about the file it is in. */
function withFileAsArtifact(problem: ConfigurationProblem): ListedProblem & ConfigurationProblem {
  return { ...problem, artifact: problem.file };
}

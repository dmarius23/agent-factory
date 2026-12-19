import { FEATURE_STATUS_NAMES, sampleProject } from '../core/index.js';
import type { Feature, InventedProject, ProjectSnapshot } from '../core/index.js';
import { checkProject } from './check-project.js';
import { actsNextLines } from './acts-next-lines.js';
import { coverageLines, projectCoverageLines } from './coverage-lines.js';
import { approvalLines } from './approval-lines.js';
import { DRIFT_NOT_SET_UP, snapshotWithDrift } from './drift-view.js';
import type { DriftView } from './drift-view.js';
import { widest } from './column-width.js';
import { freshnessLines } from './freshness-lines.js';
import { questionLines } from './question-lines.js';
import { readProject } from './read-project.js';
import type { Environment, ProjectRead } from './read-project.js';
import { ticketLines } from './ticket-lines.js';
import { unreadableSourceLines } from './unreadable-source-lines.js';
import { userStoryLines } from './user-story-lines.js';

/** Where the command-line tool prints: the standard output and the standard error of its process, line by line. */
interface Output {
  print: (line: string) => void;
  printError: (line: string) => void;
}

const USAGE = [
  'Usage: agent-factory status [feature] [--json] [--sample]',
  '       agent-factory check [--json] [--sample] [--range=<from>..<to>]',
  '  status            Print every Feature with its Feature status.',
  '  status <feature>  Print one Feature with who approved its Spec and its breakdown, and when, and its User stories with their Tickets and its Questions.',
  '  check             List every problem of the project, errors first. Exit 1 when there is an error.',
  '  --range=<from>..<to>  With check: judge the commits after <from> up to <to> only, merged or not, and leave <to> out for the newest commit.',
  '  --json            Print JSON, with the content of the project snapshot, instead of text.',
  '  --sample          Run on the sample project, invented data that ships with agent-factory.',
];

/** What the tool can use besides its arguments. */
export interface RunEnvironment extends Environment {
  /** The project that `--sample` runs on. Without it, the sample project that ships with the package. */
  sample?: InventedProject;
  /** The current time. Without it, the clock. */
  now?: Date;
}

/**
 * Runs `agent-factory <args>` and returns its exit code: 0 when all is well, 2 when the tool could
 * not run: no Project configuration, a problem in it, no source for a store, a source that cannot
 * be read, or a name that no Feature has. It never prints a stack trace.
 */
export function run(
  args: readonly string[],
  output: Output,
  environment: RunEnvironment = {},
): number {
  const flags = args.filter((arg) => arg.startsWith('--'));
  const [command, featureName] = args.filter((arg) => !arg.startsWith('--'));
  const rangeFlag = flags.find((flag) => flag.startsWith('--range='));
  const range = rangeFlag?.slice('--range='.length);
  const unknownFlag = flags.find(
    (flag) => flag !== '--json' && flag !== '--sample' && flag !== rangeFlag,
  );
  if (unknownFlag !== undefined || (command !== 'status' && command !== 'check')) {
    output.printError(
      unknownFlag !== undefined
        ? `"${unknownFlag}" is not an option.`
        : command === undefined
          ? 'Name a command.'
          : `"${command}" is not a command.`,
    );
    USAGE.forEach(output.printError);
    return 2;
  }
  const sample = flags.includes('--sample');
  const json = flags.includes('--json');
  const now = environment.now ?? new Date();
  const projectRead: ProjectRead = sample
    ? {
        ok: true,
        ...(environment.sample ?? sampleProject()),
        warnings: [],
        configurationProblems: [],
      }
    : readProject(environment);
  if (command === 'check') {
    if (featureName !== undefined) {
      output.printError('"check" lists the problems of the whole project and takes no name.');
      return 2;
    }
    return checkProject(
      { projectRead, sample, json, now, ...(range === undefined ? {} : { range }) },
      output,
    );
  }
  if (range !== undefined) {
    output.printError('"status" takes no range. Use --range with "check".');
    return 2;
  }
  if (!projectRead.ok) {
    projectRead.lines.forEach(output.printError);
    return 2;
  }
  projectRead.warnings.forEach(output.printError);
  if (!json) freshnessLines(projectRead.freshness ?? []).forEach(output.printError);
  const withDrift = snapshotWithDrift(projectRead, now);
  if ('error' in withDrift) {
    output.printError(withDrift.error);
    return 2;
  }
  const { snapshot, drift } = withDrift;
  const everyFeature = [...snapshot.features, ...snapshot.droppedFeatures];
  const feature = everyFeature.find((candidate) => candidate.name === featureName);
  if (featureName !== undefined && feature === undefined) {
    const names = everyFeature.map((candidate) => candidate.name).join(', ');
    output.printError(
      `"${featureName}" is not a Feature of the project. Its Features are: ${names}.`,
    );
    return 2;
  }
  if (json) {
    output.print(JSON.stringify(feature ?? { ...snapshot, driftSetUp: drift.setUp }, null, 2));
    return 0;
  }
  if (sample) output.print('Sample project: invented data that ships with agent-factory.');
  unreadableSourceLines(snapshot).forEach(output.print);
  if (sample || snapshot.sources.some(({ read: wasRead }) => !wasRead)) output.print('');
  if (feature !== undefined) {
    statusLines([feature], feature.name.length).forEach(output.print);
    approvalLines(feature).forEach(output.print);
    userStoryLines(feature).forEach(output.print);
    questionLines(feature).forEach(output.print);
    if (!drift.setUp) {
      output.print('');
      output.print(DRIFT_NOT_SET_UP);
    }
    return 0;
  }
  projectLines(snapshot, drift).forEach(output.print);
  return 0;
}

/** The Features of the project, and apart from them, under a line of their own, the Dropped Features. */
function projectLines(snapshot: ProjectSnapshot, drift: DriftView): string[] {
  const { features, droppedFeatures } = snapshot;
  const width = widest([...features, ...droppedFeatures].map(({ name }) => name));
  const coverage = [...projectCoverageLines(snapshot), ...driftCountLines(snapshot, drift)];
  const apart = coverage.length === 0 ? [] : ['', ...coverage];
  if (droppedFeatures.length === 0) return [...statusLines(features, width), ...apart];
  return [
    ...statusLines(features, width),
    ...apart,
    '',
    'Dropped, left out of every count:',
    ...statusLines(droppedFeatures, width),
  ];
}

/** How many Features carry a Drift mark, or that drift is not set up. Nothing while none does. */
function driftCountLines(snapshot: ProjectSnapshot, drift: DriftView): string[] {
  if (!drift.setUp) return [DRIFT_NOT_SET_UP];
  if (snapshot.driftedFeatures === 0) return [];
  const total = snapshot.features.length;
  return [`Drift: ${snapshot.driftedFeatures} of ${total} Features carry a Drift mark.`];
}

/**
 * One line per Feature: its short name and its Feature status, in two columns, the first as wide
 * as given. Under it, one line per Ticket of the Feature.
 */
function statusLines(features: readonly Feature[], width: number): string[] {
  return features.flatMap((feature) => [
    `${feature.name.padEnd(width)}  ${FEATURE_STATUS_NAMES[feature.status]}${note(feature)}${openQuestionsNote(feature)}${feature.blocked ? ' [Blocked]' : ''}${feature.drift ? ' [Drift]' : ''}`,
    ...actsNextLines(feature),
    ...coverageLines(feature),
    ...dependencyLines(feature),
    ...ticketLines(feature),
  ]);
}

/**
 * What a Feature waits for, one line for each dependency that is not met: the Feature, the stage
 * and where that Feature stands. A Blocked Feature whose dependency names an unknown or
 * Dropped Feature, or lies in a circle, is explained by the problem that `check` will list.
 * Then the Features that wait for this one.
 */
function dependencyLines(feature: Feature): string[] {
  const waits = feature.waitsFor.map(
    ({ feature: waited, stage, status }) =>
      `  Waits for ${waited} at ${stage} (${FEATURE_STATUS_NAMES[status]})`,
  );
  const unknown = feature.dependenciesUnknown.map(
    ({ feature: waited, stage }) =>
      `  Cannot tell whether ${waited} reached ${stage}: its Feature status is Unknown`,
  );
  const waitedFor =
    feature.waitedForBy.length === 0 ? [] : [`  Waited for by ${feature.waitedForBy.join(', ')}`];
  return [...waits, ...unknown, ...waitedFor];
}

/**
 * What stands beside the Feature status: for a breakdown that waits for approval, whether its
 * Tickets exist; once the breakdown is approved, how many of the Tickets are done, not counting
 * those closed as wontfix. Nothing for a Dropped Feature, which is left out of every count.
 */
function note(feature: Feature): string {
  if (feature.status === 'dropped') return '';
  if (feature.status === 'breakdown-awaiting-approval') {
    return feature.tickets.length > 0 ? ' (Tickets exist)' : ' (no Tickets yet)';
  }
  if (feature.breakdownApproval === undefined) return '';
  return ` (${feature.ticketsDone} of ${feature.ticketsTotal} Tickets done)`;
}

/** The number of open Questions beside the status, whenever there is one and the status does not already say it (Needs info). */
function openQuestionsNote({ openQuestions, status }: Feature): string {
  if (openQuestions === 0 || status === 'needs-info') return '';
  return ` (${openQuestions} open Question${openQuestions === 1 ? '' : 's'})`;
}

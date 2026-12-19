import {
  buildProjectSnapshot,
  FEATURE_STATUS_NAMES,
  sampleProject,
  TICKET_STATUS_NAMES,
} from '../core/index.js';
import type { Actor, Feature, InventedProject, ProjectSnapshot } from '../core/index.js';
import { approvalLines } from './approval-lines.js';
import { unreadableSourceLines } from './unreadable-source-lines.js';
import { userStoryLines } from './user-story-lines.js';

/** Where the command-line tool prints: the standard output and the standard error of its process, line by line. */
export interface Output {
  print: (line: string) => void;
  printError: (line: string) => void;
}

const USAGE = [
  'Usage: agent-factory status [feature]',
  '  status            Print every Feature with its Feature status.',
  '  status <feature>  Print one Feature with who approved its Spec and its breakdown, and when, and its User stories with their Tickets.',
];

/**
 * Runs `agent-factory <args>` and returns its exit code: 0 when all is well, 2 when the tool could
 * not run, which includes a name that no Feature has. Until real stores can be read, it runs on
 * the sample project.
 */
export function run(
  args: readonly string[],
  output: Output,
  project: InventedProject = sampleProject(),
): number {
  const [command, featureName] = args;
  if (command !== 'status') {
    output.printError(command === undefined ? 'Name a command.' : `"${command}" is not a command.`);
    USAGE.forEach(output.printError);
    return 2;
  }
  const snapshot = buildProjectSnapshot({ ...project, now: new Date() });
  const everyFeature = [...snapshot.features, ...snapshot.droppedFeatures];
  const feature = everyFeature.find((candidate) => candidate.name === featureName);
  if (featureName !== undefined && feature === undefined) {
    const names = everyFeature.map((candidate) => candidate.name).join(', ');
    output.printError(
      `"${featureName}" is not a Feature of the project. Its Features are: ${names}.`,
    );
    return 2;
  }
  output.print('Sample project: invented data that ships with agent-factory.');
  unreadableSourceLines(snapshot).forEach(output.print);
  output.print('');
  if (feature !== undefined) {
    statusLines([feature], feature.name.length).forEach(output.print);
    approvalLines(feature).forEach(output.print);
    userStoryLines(feature).forEach(output.print);
    return 0;
  }
  projectLines(snapshot).forEach(output.print);
  return 0;
}

/** The Features of the project, and apart from them, under a line of their own, the Dropped Features. */
function projectLines(snapshot: ProjectSnapshot): string[] {
  const { features, droppedFeatures } = snapshot;
  const width = Math.max(0, ...[...features, ...droppedFeatures].map(({ name }) => name.length));
  if (droppedFeatures.length === 0) return statusLines(features, width);
  return [
    ...statusLines(features, width),
    '',
    'Dropped, left out of every count:',
    ...statusLines(droppedFeatures, width),
  ];
}

/**
 * One line per Feature: its short name and its Feature status, in two columns, the first as wide
 * as given. Under it, one line per Ticket of the Feature.
 */
function statusLines(features: readonly Feature[], width: number): string[] {
  return features.flatMap((feature) => [
    `${feature.name.padEnd(width)}  ${FEATURE_STATUS_NAMES[feature.status]}${note(feature)}${feature.blocked ? ' [Blocked]' : ''}`,
    ...actsNextLines(feature),
    ...dependencyLines(feature),
    ...ticketLines(feature),
  ]);
}

const ROLE_NAMES: Readonly<Record<Actor['role'], string>> = {
  'feature-owner': 'Feature owner',
  'question-assignee': 'Question assignee',
  'spec-approver': 'Spec approver',
  'breakdown-approver': 'breakdown approver',
  'ticket-assignee': 'Ticket assignee',
  reviewer: 'reviewer',
  agent: 'agent',
};

/** Who acts next on a Feature, by role and by person where known, and what it waits on. */
function actsNextLines({ actsNext }: Feature): string[] {
  if (actsNext.actors.length === 0) return ['  Acts next: nobody'];
  const actors = actsNext.actors.map(
    ({ role, person }) => `${ROLE_NAMES[role]}${person === undefined ? '' : ` ${person.name}`}`,
  );
  return [`  Acts next: ${actors.join(', ')} (waits on ${actsNext.waitingOn})`];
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
  const waitedFor =
    feature.waitedForBy.length === 0 ? [] : [`  Waited for by ${feature.waitedForBy.join(', ')}`];
  return [...waits, ...waitedFor];
}

/** One line per Ticket of the Feature: its Ticket ID, its Ticket status and its title, in three columns. */
function ticketLines(feature: Feature): string[] {
  const rows = feature.tickets.map((ticket) => ({
    id: ticket.id,
    status: TICKET_STATUS_NAMES[ticket.status],
    title: ticket.title,
  }));
  const idWidth = Math.max(0, ...rows.map((row) => row.id.length));
  const statusWidth = Math.max(0, ...rows.map((row) => row.status.length));
  return rows.map(
    (row) => `  ${row.id.padEnd(idWidth)}  ${row.status.padEnd(statusWidth)}  ${row.title}`,
  );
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

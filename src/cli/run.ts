import {
  buildProjectSnapshot,
  FEATURE_STATUS_NAMES,
  sampleProject,
  TICKET_STATUS_NAMES,
} from '../core/index.js';
import type { Feature, ProjectSnapshot } from '../core/index.js';
import { approvalLines } from './approval-lines.js';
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
export function run(args: readonly string[], output: Output): number {
  const [command, featureName] = args;
  if (command !== 'status') {
    output.printError(command === undefined ? 'Name a command.' : `"${command}" is not a command.`);
    USAGE.forEach(output.printError);
    return 2;
  }
  const snapshot = buildProjectSnapshot({ ...sampleProject(), now: new Date() });
  const feature = snapshot.features.find((candidate) => candidate.name === featureName);
  if (featureName !== undefined && feature === undefined) {
    const names = snapshot.features.map((candidate) => candidate.name).join(', ');
    output.printError(
      `"${featureName}" is not a Feature of the project. Its Features are: ${names}.`,
    );
    return 2;
  }
  output.print('Sample project: invented data that ships with agent-factory.');
  output.print('');
  if (feature !== undefined) {
    statusLines({ ...snapshot, features: [feature] }).forEach(output.print);
    approvalLines(feature).forEach(output.print);
    userStoryLines(feature).forEach(output.print);
    return 0;
  }
  statusLines(snapshot).forEach(output.print);
  return 0;
}

/**
 * One line per Feature: its short name and its Feature status, in two columns. Under it, one line
 * per Ticket of the Feature.
 */
function statusLines(snapshot: ProjectSnapshot): string[] {
  const width = Math.max(0, ...snapshot.features.map((feature) => feature.name.length));
  return snapshot.features.flatMap((feature) => [
    `${feature.name.padEnd(width)}  ${FEATURE_STATUS_NAMES[feature.status]}${note(feature)}`,
    ...ticketLines(feature),
  ]);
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

/** What stands beside the Feature status: for a breakdown that waits for approval, whether its Tickets exist. */
function note(feature: Feature): string {
  if (feature.status !== 'breakdown-awaiting-approval') return '';
  return feature.tickets.length > 0 ? ' (Tickets exist)' : ' (no Tickets yet)';
}

import {
  buildProjectSnapshot,
  FEATURE_STATUS_NAMES,
  sampleProject,
  TICKET_STATUS_NAMES,
} from '../core/index.js';
import type { Feature, ProjectSnapshot } from '../core/index.js';

/** Where the command-line tool prints: the standard output and the standard error of its process, line by line. */
export interface Output {
  print: (line: string) => void;
  printError: (line: string) => void;
}

const USAGE = [
  'Usage: agent-factory status',
  '  status  Print every Feature with its Feature status.',
];

/**
 * Runs `agent-factory <args>` and returns its exit code: 0 when all is well, 2 when the tool could
 * not run. Until real stores can be read, it runs on the sample project.
 */
export function run(args: readonly string[], output: Output): number {
  const [command] = args;
  if (command !== 'status') {
    output.printError(command === undefined ? 'Name a command.' : `"${command}" is not a command.`);
    USAGE.forEach(output.printError);
    return 2;
  }
  const snapshot = buildProjectSnapshot({ ...sampleProject(), now: new Date() });
  output.print('Sample project: invented data that ships with agent-factory.');
  output.print('');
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

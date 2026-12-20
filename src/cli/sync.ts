import { buildProjectSnapshot } from '../core/index.js';
import type { Feature, ProjectSnapshot, Ticket } from '../core/index.js';
import type { TicketStatus } from '../conventions/index.js';
import { atlassianCredentials, moveForwardInJira } from '../stores/index.js';
import type { HttpFetch } from '../stores/index.js';
import { configurationOf, readProject } from './read-project.js';
import type { Environment } from './read-project.js';
import { resolveSources } from './run-async.js';

type Output = { print: (line: string) => void; printError: (line: string) => void };

/** What `sync` needs from the machine it runs on. The `bin` supplies the real one. */
export interface SyncEnvironment extends Environment {
  /** The real `fetch`. */
  fetch: HttpFetch;
  /** The environment variables, which hold the Atlassian credentials of the person. */
  credentials: Record<string, string | undefined>;
  /** The current time. Without it, the clock. */
  now?: Date;
}

const USAGE = 'Usage: agent-factory sync [--dry-run]';

/** One issue that the Tracker leaves behind what git shows. */
interface Lag {
  /** The Ticket ID, or the short name of the Feature. */
  name: string;
  kind: 'Ticket' | 'Feature';
  key: string;
  /** The name of the status the issue should have. */
  target: string;
  /** The names of the statuses on the way, earliest first. */
  ladder: string[];
}

/**
 * Runs `agent-factory sync [--dry-run]`: finds the Tickets and the Feature records that Jira leaves
 * behind what git shows, and moves each of them forward in Jira, one status at a time. It moves
 * nothing back, and it never touches an approval. Returns 0 when everything is in step, 1 when an
 * issue could not be moved, and 2 when the tool could not run.
 */
export async function runSync(
  args: readonly string[],
  output: Output,
  environment: SyncEnvironment,
): Promise<number> {
  const options = args.slice(1);
  const unknown = options.find((option) => option !== '--dry-run');
  if (unknown !== undefined) {
    output.printError(`"${unknown}" is not an option of sync.`);
    output.printError(USAGE);
    return 2;
  }
  const dryRun = options.includes('--dry-run');
  const configuration = configurationOf(environment);
  const sources = await resolveSources(configuration, environment);
  const read = readProject({ ...environment, sources });
  if (!read.ok) {
    read.lines.forEach(output.printError);
    return 2;
  }
  const { tracker, ticketStatusNames } = read.configuration;
  if (tracker?.kind !== 'jira') {
    output.print('Nothing to sync: the Tracker of this project is not Jira.');
    return 0;
  }
  if (ticketStatusNames === undefined) {
    output.printError('The Project configuration does not name the Ticket statuses.');
    return 2;
  }
  const snapshot = buildProjectSnapshot({
    configuration: read.configuration,
    sources: read.sources,
    now: environment.now ?? new Date(),
  });
  // Without the Tracker or the code, nothing can be told: moving on a guess would be worse than waiting.
  const unread = snapshot.sources.filter(
    (reading) => !reading.read && (reading.source === 'tracker' || reading.source === 'code'),
  );
  if (unread.length > 0) {
    unread.forEach((reading) => {
      if (!reading.read)
        output.printError(`The ${reading.source} could not be read: ${reading.reason}`);
    });
    return 2;
  }
  const ticketLadder = [
    ticketStatusNames['in-build'],
    ticketStatusNames['in-review'],
    ticketStatusNames.done,
  ];
  const epicRung = tracker.epicStatuses?.breakdownApproved;
  const epicLadder = epicRung === undefined ? ticketLadder : [epicRung, ...ticketLadder];
  const lags = lagsOf(snapshot, ticketStatusNames, ticketLadder, epicLadder);
  if (lags.length === 0) {
    output.print('Jira is in step with git: nothing to move.');
    return 0;
  }
  const credentials = atlassianCredentials(environment.credentials);
  if (!dryRun && !credentials.ok) {
    output.printError(credentials.reason);
    return 2;
  }
  let failed = 0;
  for (const lag of lags) {
    const label = `${lag.kind} ${lag.name} (${lag.key})`;
    if (dryRun || !credentials.ok) {
      output.print(`Would move ${label} to "${lag.target}".`);
      continue;
    }
    const result = await moveForwardInJira({
      fetch: environment.fetch,
      credentials,
      site: tracker.site,
      issue: lag.key,
      ladder: lag.ladder,
      target: lag.target,
    });
    if (result.ok) {
      output.print(
        result.moved.length === 0
          ? `Left ${label} as it is: Jira is already at "${result.from}" or further.`
          : `Moved ${label} from "${result.from}" to "${lag.target}".`,
      );
    } else {
      failed++;
      output.printError(`Could not move ${label}: ${result.reason}`);
    }
  }
  return failed === 0 ? 0 : 1;
}

/** The Tickets and the Feature records that the problems of the snapshot say Jira leaves behind. */
function lagsOf(
  snapshot: ProjectSnapshot,
  names: Record<TicketStatus, string>,
  ticketLadder: string[],
  epicLadder: string[],
): Lag[] {
  const features = [...snapshot.features, ...snapshot.droppedFeatures];
  const tickets = new Map<string, Ticket>(
    features.flatMap((feature) => feature.tickets.map((ticket) => [ticket.id, ticket] as const)),
  );
  const featureByName = new Map<string, Feature>(
    features.map((feature) => [feature.name, feature]),
  );
  const lags: Lag[] = [];
  for (const problem of snapshot.problems) {
    const key = /\/browse\/([A-Z][A-Z0-9]*-\d+)$/.exec(problem.link)?.[1];
    if (key === undefined) continue;
    if (problem.code === 'ticket-status-differs-from-git') {
      const status = tickets.get(problem.artifact)?.status;
      if (status === 'in-build' || status === 'in-review' || status === 'done') {
        lags.push({
          name: problem.artifact,
          kind: 'Ticket',
          key,
          target: names[status],
          ladder: ticketLadder,
        });
      }
    }
    if (problem.code === 'epic-status-differs-from-git') {
      const status = featureByName.get(problem.artifact)?.status;
      const target =
        status === 'in-build'
          ? names['in-build']
          : status === 'in-review'
            ? names['in-review']
            : status === 'shipped'
              ? names.done
              : undefined;
      if (target !== undefined) {
        lags.push({ name: problem.artifact, kind: 'Feature', key, target, ladder: epicLadder });
      }
    }
  }
  // The Tickets first: a Feature record follows its Tickets.
  return lags.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'Ticket' ? -1 : 1));
}

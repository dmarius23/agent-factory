import { cleanRecording, recordingFetch } from '../stores/index.js';
import type { Exchange, HttpFetch, Recording } from '../stores/index.js';
import { runAsync } from './run-async.js';
import type { RunEnvironment } from './run.js';
import type { SourceRegistry } from './source-registry.js';

type Output = { print: (line: string) => void; printError: (line: string) => void };

type RecordedStore = 'jira' | 'confluence' | 'github';

const STORES: readonly { store: RecordedStore; name: string; source: string }[] = [
  {
    store: 'jira',
    name: 'Jira',
    source: 'Jira Cloud REST v3 (https://developer.atlassian.com/cloud/jira/platform/rest/v3/)',
  },
  {
    store: 'confluence',
    name: 'Confluence',
    source: 'Confluence Cloud REST v2 (https://developer.atlassian.com/cloud/confluence/rest/v2/)',
  },
  {
    store: 'github',
    name: 'GitHub',
    source: 'GitHub REST API (https://docs.github.com/en/rest)',
  },
];

/** What `record` needs from the machine it runs on. The `bin` supplies the real one. */
export interface RecordEnvironment {
  /** The text of a file of the repository, by its path from the root, or nothing when there is none. */
  readFile: (path: string) => string | undefined;
  /** The real `fetch`. Every exchange that goes through it is kept. */
  fetch: HttpFetch;
  /** Registers the sources of the stores, without a cache, on the `fetch` it is given. */
  buildSources: (fetch: HttpFetch) => SourceRegistry;
  /** Every credential value of the person. None of them reaches a file, a line of output or an error. */
  secrets: readonly string[];
  writeFile: (path: string, text: string) => void;
  makeDirectory: (path: string) => void;
  /** The current time. Without it, the clock. */
  now?: Date;
}

const DEFAULT_FOLDER = '.agent-factory/recordings';
const USAGE = 'Usage: agent-factory record [--out=<folder>]';

/** The store whose system an address belongs to. */
function storeOf(url: string): RecordedStore {
  const { hostname, pathname } = new URL(url);
  if (hostname === 'api.github.com') return 'github';
  const path = pathname.replace(/^\/ex\/(?:jira|confluence)\/[^/]+/, '');
  return path.startsWith('/wiki/') ? 'confluence' : 'jira';
}

/** Whether an answer says the system did not let the tool read. */
function refused({ response }: Exchange): boolean {
  return response.status === 401 || response.status === 403 || response.status >= 500;
}

/**
 * Runs `agent-factory record [--out=<folder>]`: reads the project like `status` does, keeps every
 * request and answer, cleans them and writes one recording file per store. Returns 0 when every
 * store was written, 1 when a store could not be read (the others are still written), and 2 when
 * the tool could not run.
 */
export async function runRecord(
  args: readonly string[],
  output: Output,
  environment: RecordEnvironment,
): Promise<number> {
  const flags = args.filter((arg) => arg.startsWith('--'));
  const names = args.filter((arg) => !arg.startsWith('--')).slice(1);
  const outFlag = flags.find((flag) => flag.startsWith('--out='));
  const unknown = flags.find((flag) => flag !== outFlag);
  if (unknown !== undefined || names.length > 0 || outFlag === '--out=') {
    output.printError(
      unknown !== undefined
        ? `"${unknown}" is not an option of record.`
        : names.length > 0
          ? 'record takes no name.'
          : '--out needs a folder.',
    );
    output.printError(USAGE);
    return 2;
  }
  const folder = (outFlag?.slice('--out='.length) ?? DEFAULT_FOLDER).replace(/\/+$/, '');
  const secrets = environment.secrets.filter((secret) => secret.length >= 4);
  const hide = (text: string): string =>
    secrets.reduce((result, secret) => result.split(secret).join('[token]'), text);

  const recorders = new Map(STORES.map(({ store }) => [store, recordingFetch(environment.fetch)]));
  const failures = new Map<RecordedStore, string>();
  const dispatch: HttpFetch = async (url, init) => {
    const store = storeOf(url);
    try {
      return await (recorders.get(store) as { fetch: HttpFetch }).fetch(url, init);
    } catch (error) {
      failures.set(store, error instanceof Error ? error.message : 'the request failed');
      throw error;
    }
  };

  const messages: string[] = [];
  const exitCode = await runAsync(
    ['status', '--json'],
    { print: () => {}, printError: (line) => messages.push(line) },
    { readFile: environment.readFile, sources: environment.buildSources(dispatch) },
  );
  if (exitCode === 2) {
    messages.forEach((line) => output.printError(hide(line)));
    return 2;
  }

  const day = (environment.now ?? new Date()).toISOString().slice(0, 10);
  const written: string[] = [];
  let failed = false;
  for (const { store, name, source } of STORES) {
    const exchanges = recorders.get(store)?.exchanges() ?? [];
    const reason =
      failures.get(store) ??
      (exchanges.length === 0
        ? 'the project did not ask it anything'
        : exchanges.some(refused)
          ? 'it refused or failed an answer'
          : undefined);
    if (reason !== undefined) {
      failed = true;
      output.printError(`${name} could not be read: ${hide(reason)}. No file was written for it.`);
      continue;
    }
    const recording: Recording = cleanRecording({
      _recording: {
        source: `${source}, the project of this repository`,
        handWritten: false,
        recordedOn: day,
        howToRecord:
          'Recorded with `agent-factory record` on the machine of a person who has the credentials, then cleaned of emails, account IDs, tokens and avatars and reviewed by that person. To record again, run the command again.',
      },
      exchanges,
    });
    if (written.length === 0) environment.makeDirectory(folder);
    const path = `${folder}/${store}.json`;
    environment.writeFile(path, hide(`${JSON.stringify(recording, null, 2)}\n`));
    written.push(path);
    output.print(`Wrote ${path}`);
  }
  if (written.length > 0) {
    output.print(
      'Review every file before you commit it: the cleaning removes emails, account IDs, tokens and avatars, but only you can tell that nothing private is left.',
    );
    output.print(
      'The folder is git-ignored. Copy the files you keep to src/stores/recordings, then commit them.',
    );
  }
  return failed ? 1 : 0;
}

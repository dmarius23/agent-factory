import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { serve } from '@hono/node-server';
import { configurationOf } from '../cli/read-project.js';
import type { RunEnvironment } from '../cli/run.js';
import { projectReader } from './operations/project-reader.js';
import { createReading } from './operations/reading.js';
import { signInReader } from './operations/sign-ins.js';
import type { SignIn } from './operations/sign-ins.js';
import type { StoreAccess } from './operations/approval.js';
import { createApp } from './server/app.js';

export const DEFAULT_PORT = 4777;
/** How many ports after the first one are tried when it is taken. */
const PORTS_TRIED = 100;

export const DASHBOARD_USAGE = 'Its options are --no-open, --port=<number> and --sample.';

export interface DashboardOptions {
  /** Open the page in the default browser. */
  open: boolean;
  /** The first port to try. 0 lets the system choose, which the tests use. */
  port: number;
  /** Run on the sample project that ships with the package. */
  sample: boolean;
}

/** The options of `agent-factory dashboard`, or the line that says which one is wrong and how to fix it. */
export function dashboardOptions(args: readonly string[]): DashboardOptions | { error: string } {
  const options: DashboardOptions = { open: true, port: DEFAULT_PORT, sample: false };
  for (const arg of args) {
    if (arg === '--no-open') options.open = false;
    else if (arg === '--sample') options.sample = true;
    else if (arg.startsWith('--port=')) {
      const text = arg.slice('--port='.length);
      const port = /^\d+$/.test(text) ? Number(text) : Number.NaN;
      if (!(port === 0 || (port >= 1 && port <= 65535))) {
        return {
          error: `"${arg}" is not a port. Give a number from 1 to 65535, such as --port=4777.`,
        };
      }
      options.port = port;
    } else if (arg.startsWith('--')) {
      return { error: `"${arg}" is not an option of dashboard. ${DASHBOARD_USAGE}` };
    } else {
      return { error: `"dashboard" takes no name. ${DASHBOARD_USAGE}` };
    }
  }
  return options;
}

/** What the command needs from the machine it runs on. */
export interface DashboardEnvironment {
  environment: RunEnvironment;
  /** The version of the package. */
  version: string;
  /** The folder of the built page, inside the package. */
  pageDirectory: string;
  print: (line: string) => void;
  /** Opens an address in the default browser. */
  open: (address: string) => void;
  /** Who the person is signed in as in each system, for the Session operation. Without it, nobody is listed. */
  signIns?: () => Promise<SignIn[]>;
  /** What Approve and Request changes need to write through `stores` with the person's sign-ins. Without it they record nothing. */
  access?: StoreAccess;
}

export interface RunningDashboard {
  /** The address to open, with this start's secret. */
  address: string;
  port: number;
  /** Where the program listens. */
  listening: AddressInfo;
  close: () => Promise<void>;
}

/** Starts the local program on the loopback address, at the first free port from the one asked for. */
export async function startDashboard(
  options: DashboardOptions,
  machine: DashboardEnvironment,
): Promise<RunningDashboard> {
  const secret = randomBytes(24).toString('base64url');
  const read = projectReader({ sample: options.sample, environment: machine.environment });
  // The project is read at once and then on the interval of the Project configuration, until the program stops.
  const reading = createReading({
    read,
    version: machine.version,
    now: () => new Date(),
    sample: options.sample,
  });
  reading.start();
  const attempts = options.port === 0 ? 1 : PORTS_TRIED;
  for (let port = options.port; port < options.port + attempts; port++) {
    // Filled once the port is known: with port 0 the system chooses it.
    const hosts: string[] = [];
    const app = createApp({
      secret,
      hosts,
      reading,
      version: machine.version,
      signIns: machine.signIns ?? (() => Promise.resolve([])),
      pageDirectory: machine.pageDirectory,
      ...(machine.access === undefined ? {} : { access: machine.access }),
    });
    const listened = await listen((request) => app.fetch(request), port).catch(
      (error: NodeJS.ErrnoException) => {
        if (error.code === 'EADDRINUSE') return undefined;
        throw error;
      },
    );
    if (listened === undefined) continue;
    const { server, listening } = listened;
    hosts.push(`127.0.0.1:${listening.port}`, `localhost:${listening.port}`);
    const address = `http://127.0.0.1:${listening.port}/?secret=${secret}`;
    machine.print(
      options.sample ? `Dashboard on the sample project: ${address}` : `Dashboard: ${address}`,
    );
    machine.print('Press Ctrl+C to stop it.');
    if (options.open) machine.open(address);
    return {
      address,
      port: listening.port,
      listening,
      close: () =>
        new Promise<void>((done) => {
          reading.stop();
          server.close(() => done());
          server.closeAllConnections();
        }),
    };
  }
  reading.stop();
  throw new Error(
    `No port from ${options.port} to ${options.port + attempts - 1} is free. Give another with --port=<number>.`,
  );
}

/** What `agent-factory dashboard` needs from the machine, as the CLI entry point has it. */
export interface DashboardCommandMachine {
  /** What the project is read from: the files and the sources. */
  environment: RunEnvironment;
  /** The credentials of the person, from the environment and the git-ignored file. */
  credentials: Record<string, string | undefined>;
  /** The token of the git host login of the person, or nothing. */
  loginToken: () => Promise<string | undefined>;
  version: string;
  pageDirectory: string;
  print: (line: string) => void;
  printError: (line: string) => void;
  open: (address: string) => void;
}

/**
 * `agent-factory dashboard <options>`: reads the options, wires the sign-ins and the stores, and
 * starts the local program. A wrong option gives the exit code to leave with.
 */
export async function runDashboardCommand(
  args: readonly string[],
  machine: DashboardCommandMachine,
): Promise<RunningDashboard | { exitCode: number }> {
  const options = dashboardOptions(args);
  if ('error' in options) {
    machine.printError(options.error);
    return { exitCode: 2 };
  }
  const { environment: run, credentials, loginToken } = machine;
  return startDashboard(options, {
    environment: run,
    version: machine.version,
    pageDirectory: machine.pageDirectory,
    print: machine.print,
    open: machine.open,
    access: { fetch: globalThis.fetch, environment: credentials, loginToken },
    signIns: signInReader({
      configuration: () => configurationOf(run),
      environment: credentials,
      fetch: globalThis.fetch,
      loginToken,
    }),
  });
}

function listen(
  fetch: (request: Request) => Response | Promise<Response>,
  port: number,
): Promise<{ server: Server; listening: AddressInfo }> {
  return new Promise((resolve, reject) => {
    const server = serve({ fetch, port, hostname: '127.0.0.1' }, (listening) =>
      resolve({ server: server as Server, listening }),
    );
    server.once('error', reject);
  });
}

/** Opens an address in the default browser of the machine, and does not wait for it. */
export function openInBrowser(address: string): void {
  const [command, args]: [string, string[]] =
    process.platform === 'darwin'
      ? ['open', [address]]
      : process.platform === 'win32'
        ? ['cmd', ['/c', 'start', '', address.replace(/&/g, '^&')]]
        : ['xdg-open', [address]];
  const child = spawn(command, args, { stdio: 'ignore', detached: true });
  // A machine without a browser is no reason to stop: the address is printed.
  child.on('error', () => undefined);
  child.unref();
}

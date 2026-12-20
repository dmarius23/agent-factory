import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { dashboardOptions, runDashboardCommand, startDashboard } from './command.js';
import type { RunningDashboard } from './command.js';

describe('the options of agent-factory dashboard', () => {
  it.each([
    [[], { open: true, port: 4777, sample: false }],
    [['--no-open'], { open: false, port: 4777, sample: false }],
    [['--port=5000'], { open: true, port: 5000, sample: false }],
    [['--sample'], { open: true, port: 4777, sample: true }],
    [['--sample', '--no-open', '--port=4800'], { open: false, port: 4800, sample: true }],
  ])('%j gives %j', (args, expected) => {
    expect(dashboardOptions(args)).toEqual(expected);
  });

  it.each([
    [
      ['--json'],
      '"--json" is not an option of dashboard. Its options are --no-open, --port=<number> and --sample.',
    ],
    [
      ['--port=abc'],
      '"--port=abc" is not a port. Give a number from 1 to 65535, such as --port=4777.',
    ],
    [
      ['--port=70000'],
      '"--port=70000" is not a port. Give a number from 1 to 65535, such as --port=4777.',
    ],
    [
      ['status'],
      '"dashboard" takes no name. Its options are --no-open, --port=<number> and --sample.',
    ],
  ])('%j is refused with a line that says how to fix it', (args, line) => {
    expect(dashboardOptions(args)).toEqual({ error: line });
  });
});

const running: RunningDashboard[] = [];
const blockers: ReturnType<typeof createServer>[] = [];
afterEach(async () => {
  await Promise.all(running.splice(0).map((dashboard) => dashboard.close()));
  await Promise.all(blockers.splice(0).map((s) => new Promise((done) => s.close(done))));
});

async function start(args: string[]) {
  const printed: string[] = [];
  const opened: string[] = [];
  const options = dashboardOptions(args);
  if ('error' in options) throw new Error(options.error);
  const dashboard = await startDashboard(options, {
    environment: {},
    version: '1.2.3',
    pageDirectory: new URL('./server/fixtures/page/', import.meta.url).pathname,
    print: (line) => printed.push(line),
    open: (address) => opened.push(address),
  });
  running.push(dashboard);
  return { dashboard, printed, opened };
}

/** A program that holds a port, found by the system. */
async function holdAPort(): Promise<number> {
  const blocker = createServer();
  blockers.push(blocker);
  await new Promise<void>((done) => blocker.listen(0, '127.0.0.1', done));
  return (blocker.address() as AddressInfo).port;
}

describe('agent-factory dashboard', () => {
  it('prints the address with the secret of this start and opens it in the browser', async () => {
    const { dashboard, printed, opened } = await start(['--sample', '--port=0']);

    expect(dashboard.address).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/\?secret=[\w-]{32,}$/);
    expect(printed).toEqual([
      `Dashboard on the sample project: ${dashboard.address}`,
      'Press Ctrl+C to stop it.',
    ]);
    expect(opened).toEqual([dashboard.address]);
  });

  it('does not open the browser with --no-open', async () => {
    const { opened } = await start(['--sample', '--port=0', '--no-open']);

    expect(opened).toEqual([]);
  });

  it('makes another secret at each start', async () => {
    const first = await start(['--sample', '--port=0']);
    const second = await start(['--sample', '--port=0']);

    expect(first.dashboard.address).not.toBe(second.dashboard.address);
  });

  it('listens on the loopback address only', async () => {
    const { dashboard } = await start(['--sample', '--port=0']);

    expect(dashboard.listening).toEqual({
      address: '127.0.0.1',
      family: 'IPv4',
      port: dashboard.port,
    });
  });

  it('uses the next free port when the one asked for is taken', async () => {
    const taken = await holdAPort();

    const { dashboard } = await start(['--sample', `--port=${taken}`]);

    expect(dashboard.port).toBeGreaterThan(taken);
  });

  it('serves the page and the Snapshot operation at the address it printed', async () => {
    const { dashboard } = await start(['--sample', '--port=0']);
    const { origin, searchParams } = new URL(dashboard.address);

    const page = await fetch(origin);
    const refused = await fetch(`${origin}/api/snapshot`);
    const snapshot = await fetch(`${origin}/api/snapshot`, {
      headers: { Authorization: `Bearer ${searchParams.get('secret')}` },
    });

    expect([page.status, refused.status, snapshot.status]).toEqual([200, 401, 200]);
    expect((await snapshot.json()).version).toBe('1.2.3');
  });

  it('stops when asked and leaves its port free', async () => {
    const { dashboard } = await start(['--sample', '--port=0']);
    await dashboard.close();

    await expect(fetch(dashboard.address)).rejects.toThrow();
  });
});

describe('the dashboard command as bin dispatches it', () => {
  const machine = (printed: string[]) => ({
    environment: {},
    credentials: {},
    loginToken: () => Promise.resolve(undefined),
    version: '1.2.3',
    pageDirectory: new URL('./server/fixtures/page/', import.meta.url).pathname,
    print: (line: string) => printed.push(line),
    printError: (line: string) => printed.push(`error: ${line}`),
    open: () => undefined,
  });

  it('refuses a wrong option with the line that says how to fix it and the exit code 2', async () => {
    const printed: string[] = [];

    const result = await runDashboardCommand(['--json'], machine(printed));

    expect(result).toEqual({ exitCode: 2 });
    expect(printed).toEqual([
      'error: "--json" is not an option of dashboard. Its options are --no-open, --port=<number> and --sample.',
    ]);
  });

  it('starts the dashboard with the options it was given', async () => {
    const printed: string[] = [];

    const result = await runDashboardCommand(
      ['--sample', '--port=0', '--no-open'],
      machine(printed),
    );

    if ('exitCode' in result) throw new Error('The dashboard did not start.');
    running.push(result);
    expect(printed).toEqual([
      `Dashboard on the sample project: ${result.address}`,
      'Press Ctrl+C to stop it.',
    ]);
  });
});

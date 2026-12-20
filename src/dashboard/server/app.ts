import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { timingSafeEqual } from 'node:crypto';
import { Hono } from 'hono';
import type { Reading } from '../operations/reading.js';
import { approveOperation, requestChangesOperation } from '../operations/approval.js';
import type { StoreAccess } from '../operations/approval.js';
import { specOperation } from '../operations/spec.js';
import { sessionOperation } from '../operations/session.js';
import type { SignIn } from '../operations/sign-ins.js';

/** What the local program needs. */
export interface DashboardOptions {
  /** Made at each start. Every operation is refused without it. */
  secret: string;
  /** The host names the program is addressed by, with the port: `127.0.0.1:4777`. A request for another one is refused. */
  hosts: readonly string[];
  /** The project as the local program holds it: the Snapshot and Refresh now operations. */
  reading: Reading;
  /** The version of the package. */
  version: string;
  /** Who the person is signed in as, for the Session operation. */
  signIns: () => Promise<SignIn[]>;
  /** The folder of the built page, which ships in the package. */
  pageDirectory: string;
  /** What the writes need of the machine. Without it, Approve and Request changes record nothing. */
  access?: StoreAccess;
}

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.json': 'application/json; charset=utf-8',
};

/** The page may load nothing from outside the package, and may not be framed. */
const POLICY =
  "default-src 'self'; connect-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

const NO_ACCESS =
  'This dashboard was started without access to the stores, so nothing can be recorded. Nothing was changed.';

function sameSecret(given: string | undefined, secret: string): boolean {
  const expected = Buffer.from(`Bearer ${secret}`);
  const actual = Buffer.from(given ?? '');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/**
 * The local program as a Hono app: the page, and the operations the page calls under `/api`. Tests
 * call it through `app.request`; the command serves it on the loopback address.
 */
export function createApp(options: DashboardOptions): Hono {
  const app = new Hono();

  // Nothing is served to another host name (DNS rebinding) or to a request from another website.
  app.use('*', async (c, next) => {
    const { host } = new URL(c.req.url);
    const origin = c.req.header('Origin');
    const site = c.req.header('Sec-Fetch-Site');
    const fromAnotherWebsite =
      (origin !== undefined && origin !== 'null'
        ? new URL(origin).host !== host
        : origin === 'null') ||
      (site !== undefined && site !== 'same-origin' && site !== 'none');
    if (!options.hosts.includes(host) || fromAnotherWebsite) {
      return c.json(
        { error: 'This request is refused: it does not come from the dashboard page.' },
        403,
      );
    }
    await next();
    c.header('Content-Security-Policy', POLICY);
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('Cache-Control', 'no-store');
  });

  app.use('/api/*', async (c, next) => {
    if (!sameSecret(c.req.header('Authorization'), options.secret)) {
      return c.json(
        { error: 'The secret is missing or wrong. Open the address the command printed.' },
        401,
      );
    }
    await next();
  });

  app.get('/api/snapshot', async (c) => {
    const answer = await options.reading.snapshot(c.req.query('since'));
    return c.json(answer, 'unchanged' in answer || answer.ok ? 200 : 503);
  });

  app.post('/api/refresh', async (c) => {
    const answer = await options.reading.refreshNow();
    return c.json(answer, answer.ok ? 200 : 503);
  });

  // The Spec of a Feature: its content, drawn as a document and cleaned. Read-only: nothing edits a Spec.
  app.get('/api/spec/:name', async (c) => {
    const answer = await specOperation({
      read: () => options.reading.projectRead(),
      name: c.req.param('name'),
    });
    return c.json(answer, answer.ok ? 200 : answer.status);
  });

  // The only writes of the dashboard. They go through `stores` with the sign-ins of the person.
  const refused = (
    reason: string,
    status: 400 | 503,
  ): { ok: false; status: 400 | 503; reason: string } => ({ ok: false, status, reason });

  app.post('/api/approve', async (c) => {
    const body = (await c.req.json().catch(() => undefined)) as
      | { feature?: unknown; subject?: unknown }
      | undefined;
    const { feature, subject } = body ?? {};
    if (typeof feature !== 'string' || (subject !== 'spec' && subject !== 'breakdown')) {
      return c.json(
        refused('Send {"feature": "<name>", "subject": "spec"} or "breakdown".', 400),
        400,
      );
    }
    if (options.access === undefined) return c.json(refused(NO_ACCESS, 503), 503);
    const answer = await approveOperation(
      { reading: options.reading, access: options.access, signIns: options.signIns },
      { feature, subject },
    );
    return c.json(answer, answer.ok ? 200 : answer.status);
  });

  app.post('/api/request-changes', async (c) => {
    const body = (await c.req.json().catch(() => undefined)) as
      | { feature?: unknown; comment?: unknown }
      | undefined;
    const { feature, comment } = body ?? {};
    if (typeof feature !== 'string' || typeof comment !== 'string') {
      return c.json(
        refused('Send {"feature": "<name>", "comment": "<what to change>"}.', 400),
        400,
      );
    }
    if (options.access === undefined) return c.json(refused(NO_ACCESS, 503), 503);
    const answer = await requestChangesOperation(
      { reading: options.reading, access: options.access, signIns: options.signIns },
      { feature, comment },
    );
    return c.json(answer, answer.ok ? 200 : answer.status);
  });

  app.get('/api/session', async (c) =>
    c.json(
      await sessionOperation({
        reading: options.reading,
        version: options.version,
        signIns: options.signIns,
      }),
    ),
  );

  // The page says whether its tab is shown: while it is hidden, nothing is refreshed.
  app.post('/api/visibility', async (c) => {
    const body: unknown = await c.req.json().catch(() => undefined);
    const visible = (body as { visible?: unknown } | undefined)?.visible;
    if (typeof visible !== 'boolean') {
      return c.json({ error: 'Send {"visible": true} or {"visible": false}.' }, 400);
    }
    options.reading.setVisible(visible);
    return c.body(null, 204);
  });

  // The files of the page hold no project data, so they need no secret: a script tag cannot send one.
  app.get('*', async (c) => {
    const path = decodeURIComponent(new URL(c.req.url).pathname);
    const relative = normalize(path === '/' ? '/index.html' : path).replace(/^[/\\]+/, '');
    if (relative.split(sep).includes('..') || relative.includes('\0')) return c.notFound();
    const type = TYPES[extname(relative)];
    if (type === undefined) return c.notFound();
    try {
      const body = await readFile(join(options.pageDirectory, relative));
      return c.body(new Uint8Array(body), 200, { 'Content-Type': type });
    } catch {
      return c.notFound();
    }
  });

  return app;
}

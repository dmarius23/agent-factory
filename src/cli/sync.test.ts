import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { inventProject } from '../core/index.js';
import type { InventedFeature, InventedProject } from '../core/index.js';
import type { HttpAnswer, HttpFetch } from '../stores/index.js';
import { createSourceRegistry } from './source-registry.js';
import { runSync } from './sync.js';

/** The Project configuration of this repository: Jira, Confluence and GitHub. */
const readFile = (path: string): string | undefined => {
  try {
    return readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
  } catch {
    return undefined;
  }
};

const credentials = { ATLASSIAN_EMAIL: 'ana@example.com', ATLASSIAN_API_TOKEN: 'tok-1' };
const WORKFLOW = ['Ready for agent', 'Ready', 'In build', 'In Review', 'Done'];

const answer = (status: number, body: unknown = {}): HttpAnswer => ({
  status,
  json: () => Promise.resolve(body),
});

/** A fake Jira: each issue has a status, and offers a move to every later status of the workflow. */
function fakeJira(statuses: Record<string, string>) {
  const moves: string[] = [];
  const fetch: HttpFetch = (url, init) => {
    const key = /issue\/([A-Z]+-\d+)/.exec(url)?.[1] ?? '';
    if (init?.method === 'POST') {
      const { transition } = JSON.parse(init.body ?? '{}') as { transition: { id: string } };
      statuses[key] = transition.id;
      moves.push(`${key}: ${transition.id}`);
      return Promise.resolve(answer(204));
    }
    if (url.endsWith('/transitions')) {
      const later = WORKFLOW.slice(WORKFLOW.indexOf(statuses[key] ?? '') + 1);
      return Promise.resolve(
        answer(200, { transitions: later.map((to) => ({ id: to, to: { name: to } })) }),
      );
    }
    return Promise.resolve(answer(200, { fields: { status: { name: statuses[key] } } }));
  };
  return { fetch, moves };
}

async function sync(project: InventedProject, jira: HttpFetch, ...args: string[]) {
  const sources = createSourceRegistry();
  sources.register('tracker', 'jira', () => ({ facts: { tracker: project.sources.tracker } }));
  sources.register('spec-store', 'confluence', () => ({
    facts: { specStore: project.sources.specStore, approvals: project.sources.approvals },
  }));
  sources.register('code', 'github', () => ({ facts: { code: project.sources.code } }));
  const printed: string[] = [];
  const errors: string[] = [];
  const exitCode = await runSync(
    ['sync', ...args],
    { print: (line) => printed.push(line), printError: (line) => errors.push(line) },
    { readFile, sources, fetch: jira, credentials, now: new Date('2026-12-18T09:30:00Z') },
  );
  return { exitCode, printed, errors };
}

const payments = (feature: InventedFeature): InventedProject =>
  inventProject()
    .feature('payments', { spec: 'approved', breakdown: 'approved', ...feature })
    .build();

// In the invented project the Feature record is SHOP-1, and its Tickets are SHOP-2, SHOP-3.
const behind = payments({
  trackerStatus: 'Ready',
  tickets: [
    { status: 'Ready for agent', work: ['commit-on-default-branch'] },
    { status: 'Ready for agent' },
  ],
});

describe('agent-factory sync', () => {
  it('moves a Ticket that git shows done through each status, and the Feature record to the stage git shows', async () => {
    const jira = fakeJira({
      'SHOP-1': 'Ready',
      'SHOP-2': 'Ready for agent',
      'SHOP-3': 'Ready for agent',
    });

    const { exitCode, printed } = await sync(behind, jira.fetch);

    expect(exitCode).toBe(0);
    expect(jira.moves).toEqual([
      'SHOP-2: In build',
      'SHOP-2: In Review',
      'SHOP-2: Done',
      'SHOP-1: In build',
    ]);
    expect(printed).toEqual([
      'Moved Ticket payments.T1 (SHOP-2) from "Ready for agent" to "Done".',
      'Moved Feature payments (SHOP-1) from "Ready" to "In build".',
    ]);
  });

  it('only says what it would move with --dry-run, and moves nothing', async () => {
    const jira = fakeJira({
      'SHOP-1': 'Ready',
      'SHOP-2': 'Ready for agent',
      'SHOP-3': 'Ready for agent',
    });

    const { exitCode, printed } = await sync(behind, jira.fetch, '--dry-run');

    expect(exitCode).toBe(0);
    expect(jira.moves).toEqual([]);
    expect(printed).toEqual([
      'Would move Ticket payments.T1 (SHOP-2) to "Done".',
      'Would move Feature payments (SHOP-1) to "In build".',
    ]);
  });

  it('moves nothing when Jira is in step with git', async () => {
    const jira = fakeJira({});
    const inStep = payments({
      trackerStatus: 'Ready',
      tickets: [{ status: 'Ready for agent' }],
    });

    const { exitCode, printed } = await sync(inStep, jira.fetch);

    expect(exitCode).toBe(0);
    expect(printed).toEqual(['Jira is in step with git: nothing to move.']);
    expect(jira.moves).toEqual([]);
  });

  it('never moves an issue back when Jira is ahead of git', async () => {
    const jira = fakeJira({ 'SHOP-2': 'Done' });
    const ahead = payments({
      tickets: [{ status: 'Done', work: ['unmerged-branch'] }],
    });

    const { exitCode, printed } = await sync(ahead, jira.fetch);

    expect(exitCode).toBe(0);
    expect(jira.moves).toEqual([]);
    expect(printed).toEqual([
      'Left Ticket payments.T1 (SHOP-2) as it is: Jira is already at "Done" or further.',
    ]);
  });

  it('exits with 1 and says why when an issue cannot be moved', async () => {
    const fetch: HttpFetch = (url, init) =>
      Promise.resolve(
        init?.method === 'POST'
          ? answer(403)
          : url.endsWith('/transitions')
            ? answer(200, { transitions: [{ id: 'In build', to: { name: 'In build' } }] })
            : answer(200, { fields: { status: { name: 'Ready for agent' } } }),
      );

    const { exitCode, errors } = await sync(behind, fetch);

    expect(exitCode).toBe(1);
    expect(errors).toContain(
      'Could not move Ticket payments.T1 (SHOP-2): The account may not move SHOP-2 in Jira.',
    );
  });

  it('exits with 2 and moves nothing when the Atlassian credentials are missing', async () => {
    const jira = fakeJira({});
    const sources = createSourceRegistry();
    sources.register('tracker', 'jira', () => ({ facts: { tracker: behind.sources.tracker } }));
    sources.register('spec-store', 'confluence', () => ({
      facts: { specStore: behind.sources.specStore, approvals: behind.sources.approvals },
    }));
    sources.register('code', 'github', () => ({ facts: { code: behind.sources.code } }));
    const errors: string[] = [];

    const exitCode = await runSync(
      ['sync'],
      { print: () => undefined, printError: (line) => errors.push(line) },
      { readFile, sources, fetch: jira.fetch, credentials: {} },
    );

    expect(exitCode).toBe(2);
    expect(errors[0]).toContain('No Atlassian credential: ATLASSIAN_EMAIL is not set.');
    expect(jira.moves).toEqual([]);
  });

  it('names an option it does not know and exits with 2', async () => {
    const { exitCode, errors } = await sync(behind, fakeJira({}).fetch, '--force');

    expect(exitCode).toBe(2);
    expect(errors).toEqual([
      '"--force" is not an option of sync.',
      'Usage: agent-factory sync [--dry-run]',
    ]);
  });
});

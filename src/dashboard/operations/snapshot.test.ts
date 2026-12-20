import { describe, expect, it } from 'vitest';
import { inventProject, sampleProject } from '../../core/index.js';
import type { ProjectRead } from '../../cli/read-project.js';
import { snapshotOperation } from './snapshot.js';

const NOW = new Date('2026-12-01T10:00:00Z');

function readOf(extra: Partial<Extract<ProjectRead, { ok: true }>> = {}): ProjectRead {
  return { ok: true, ...sampleProject(), warnings: [], configurationProblems: [], ...extra };
}

async function answerOf(read: ProjectRead, sample = true) {
  const answer = await snapshotOperation({
    read: () => Promise.resolve(read),
    version: '1',
    now: NOW,
    sample,
  });
  if (!answer.ok) throw new Error('not ok');
  return answer;
}

describe('the freshness of each source in the Snapshot operation', () => {
  it('says each source was read at the time of the reading when its store keeps no cache', async () => {
    const answer = await answerOf(readOf());

    expect(answer.sources).toEqual([
      {
        source: 'tracker',
        system: 'the sample project',
        state: 'read',
        lastRead: NOW.toISOString(),
      },
      {
        source: 'spec-store',
        system: 'the sample project',
        state: 'read',
        lastRead: NOW.toISOString(),
      },
      {
        source: 'approvals',
        system: 'the sample project',
        state: 'read',
        lastRead: NOW.toISOString(),
      },
      { source: 'code', system: 'the sample project', state: 'read', lastRead: NOW.toISOString() },
    ]);
  });

  it('gives the last reading that the store says, for the sources of that store', async () => {
    const answer = await answerOf(
      readOf({ freshness: [{ store: 'spec-store', lastRead: '2026-12-01T09:59:40Z' }] }),
    );

    expect(answer.sources.map(({ source, lastRead }) => [source, lastRead])).toEqual([
      ['tracker', NOW.toISOString()],
      ['spec-store', '2026-12-01T09:59:40Z'],
      ['approvals', '2026-12-01T09:59:40Z'],
      ['code', NOW.toISOString()],
    ]);
  });

  it('marks a source whose system limits requests, with the age of its facts and when it answers again', async () => {
    const answer = await answerOf(
      readOf({
        freshness: [
          {
            store: 'tracker',
            lastRead: '2026-12-01T09:50:00Z',
            limited: { ageSeconds: 600, retryAt: '2026-12-01T10:05:00Z' },
          },
        ],
      }),
    );

    expect(answer.sources[0]).toEqual({
      source: 'tracker',
      system: 'the sample project',
      state: 'limited',
      lastRead: '2026-12-01T09:50:00Z',
      ageSeconds: 600,
      retryAt: '2026-12-01T10:05:00Z',
    });
  });

  it('marks a source that could not be read, with why, and gives no last reading for it', async () => {
    const base = sampleProject();
    const answer = await answerOf(
      readOf({
        sources: {
          ...base.sources,
          unreadable: [
            { source: 'tracker', reason: 'Jira could not be reached.', failure: 'no-network' },
          ],
        },
      }),
    );

    expect(answer.sources[0]).toEqual({
      source: 'tracker',
      system: 'the sample project',
      state: 'unreadable',
      reason: 'Jira could not be reached.',
      failure: 'no-network',
    });
    expect(answer.sources.slice(1).map(({ state }) => state)).toEqual(['read', 'read', 'read']);
  });

  it('names the system of each source from the Project configuration', async () => {
    const answer = await answerOf(
      readOf({
        configuration: {
          ...sampleProject().configuration,
          tracker: { kind: 'jira', site: 'example.atlassian.net', project: 'SHOP' },
          specStore: {
            kind: 'confluence',
            site: 'example.atlassian.net',
            space: 'SHOP',
            parentPage: '1',
          },
          code: { gitHost: 'github', repository: 'acme/shop', defaultBranch: 'main' },
        },
      }),
      false,
    );

    expect(answer.sources.map(({ source, system }) => [source, system])).toEqual([
      ['tracker', 'Jira'],
      ['spec-store', 'Confluence'],
      ['approvals', 'Confluence'],
      ['code', 'GitHub'],
    ]);
  });

  it('says that it was read by this project when it is a project of files', async () => {
    const answer = await answerOf(
      readOf({
        configuration: {
          ...sampleProject().configuration,
          tracker: { kind: 'local-markdown', folder: '.scratch' },
          specStore: { kind: 'repository-files', folder: 'docs/specs' },
        },
      }),
      false,
    );

    expect(answer.sources.map(({ system }) => system)).toEqual([
      'the files of the repository',
      'the files of the repository',
      'the files of the repository',
      'GitHub',
    ]);
  });
});

describe('the interval of the Snapshot operation', () => {
  it('is 20 seconds unless the Project configuration says another', async () => {
    expect((await answerOf(readOf())).refreshIntervalSeconds).toBe(20);
    expect(
      (
        await answerOf(
          readOf({
            configuration: { ...sampleProject().configuration, refreshIntervalSeconds: 60 },
          }),
        )
      ).refreshIntervalSeconds,
    ).toBe(60);
  });
});

describe('a Feature that the project invented', () => {
  it('is in the snapshot of the answer', async () => {
    const answer = await answerOf(
      readOf(inventProject().feature('billing', { title: 'Billing', spec: 'approved' }).build()),
    );

    expect(answer.snapshot.features.map(({ name }) => name)).toEqual(['billing']);
  });
});

describe('the Project configuration in the Snapshot operation', () => {
  it('gives the Project configuration as read and its problems, for the Settings view', async () => {
    const configuration = { refreshIntervalSeconds: 45, ticketMovers: [{ name: 'Ana Pop' }] };
    const problem = {
      code: 'configuration-key-unknown' as const,
      severity: 'warning' as const,
      file: 'docs/agents/agent-factory.md' as const,
      key: 'colour',
      message: 'The key "colour" is not known.',
      place: { line: 4, column: 1, length: 6 },
    };

    const answer = await answerOf(readOf({ configuration, configurationProblems: [problem] }));

    expect(answer.configuration).toEqual(configuration);
    expect(answer.configurationProblems).toEqual([problem]);
  });
});

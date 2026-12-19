import { describe, expect, it } from 'vitest';
import { noCredentials, refusal, unreachable } from './failures.js';

describe('the failures of a store', () => {
  it.each([
    ['Jira', 'no-credentials', 'No Atlassian credential: ATLASSIAN_EMAIL is not set.'],
    ['Confluence', 'no-credentials', 'No Atlassian credential: ATLASSIAN_EMAIL is not set.'],
    ['GitHub', 'no-credentials', 'No GitHub credential: GH_TOKEN is not set.'],
  ] as const)(
    'gives %s without a credential the reason %s, naming the system',
    (system, failure, message) => {
      expect(noCredentials(system, message)).toEqual({ unavailable: message, failure });
    },
  );

  const project = { kind: 'project', key: 'AF', site: 'example.atlassian.net' } as const;
  const space = { kind: 'space', key: 'AgentFacto', site: 'example.atlassian.net' } as const;
  const page = {
    kind: 'page',
    id: '692322305',
    setting: 'parent-page',
    space: 'AgentFacto',
    site: 'example.atlassian.net',
  } as const;
  const repository = { kind: 'repository', key: 'acme/shop' } as const;

  it.each([
    ['Jira', 401, project, 'no-credentials', 'Jira rejected the Atlassian email and API token.'],
    [
      'Confluence',
      401,
      page,
      'no-credentials',
      'Confluence rejected the Atlassian email and API token.',
    ],
    ['GitHub', 401, repository, 'no-credentials', 'GitHub rejected the token.'],
    ['Jira', 403, project, 'not-allowed', 'Jira does not let this account read the project "AF".'],
    [
      'Confluence',
      403,
      page,
      'not-allowed',
      'Confluence does not let this account read the page 692322305 of the space "AgentFacto".',
    ],
    [
      'GitHub',
      403,
      repository,
      'not-allowed',
      'GitHub does not let this account read the pull requests of acme/shop.',
    ],
    [
      'Jira',
      404,
      project,
      'not-found',
      'Jira has no project "AF" on example.atlassian.net. Correct "project" under "tracker"',
    ],
    [
      'Jira',
      400,
      project,
      'not-found',
      'Jira has no project "AF" on example.atlassian.net. Correct "project" under "tracker"',
    ],
    [
      'Confluence',
      404,
      space,
      'not-found',
      'Confluence has no space "AgentFacto" on example.atlassian.net. Correct "space" under "spec-store"',
    ],
    [
      'Confluence',
      404,
      page,
      'not-found',
      'Confluence has no page 692322305 on example.atlassian.net. Correct "parent-page" under "spec-store"',
    ],
    [
      'GitHub',
      404,
      repository,
      'not-found',
      'GitHub has no repository acme/shop, or this account cannot see it. Correct "repository" under "code"',
    ],
    ['Jira', 429, project, 'limited', 'Jira limits the requests of this account at the moment.'],
    [
      'Confluence',
      429,
      page,
      'limited',
      'Confluence limits the requests of this account at the moment.',
    ],
    [
      'GitHub',
      429,
      repository,
      'limited',
      'GitHub limits the requests of this account at the moment.',
    ],
    ['Jira', 503, project, 'no-network', 'Jira answered 503, so it cannot be read at the moment.'],
  ] as const)(
    'gives %s answering %i about %j the reason %s',
    (system, status, subject, failure, start) => {
      const result = refusal(system, status, subject);

      expect(result.failure).toBe(failure);
      expect(result.unavailable.startsWith(start)).toBe(true);
    },
  );

  it('says where it looked when the network fails', () => {
    expect(unreachable('Jira', 'example.atlassian.net', 'tracker')).toEqual({
      unavailable:
        'Jira could not be reached at example.atlassian.net. Check the network and the "site" under "tracker" in docs/agents/issue-tracker.md.',
      failure: 'no-network',
    });
  });
});

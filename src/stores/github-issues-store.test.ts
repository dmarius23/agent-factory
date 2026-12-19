import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ProjectConfiguration } from '../conventions/index.js';
import { createSourceRegistry } from '../cli/source-registry.js';
import type { StoreReading } from '../cli/source-registry.js';
import {
  checkSourceFacts,
  createGitHubIssuesSource,
  registerGitHubIssuesSource,
  replayFetch,
} from './index.js';
import type { HttpFetch, Recording } from './index.js';

const recording = JSON.parse(
  readFileSync(new URL('./recordings/github-acme-shop-issues.json', import.meta.url), 'utf8'),
) as Recording;

const configuration: ProjectConfiguration = {
  tracker: { kind: 'github-issues', repository: 'acme/shop' },
  ticketStatusNames: {
    'needs-triage': 'needs-triage',
    'needs-info': 'needs-info',
    'ready-for-agent': 'ready-for-agent',
    'ready-for-human': 'ready-for-human',
    wontfix: 'wontfix',
    'in-build': 'in-build',
    'in-review': 'in-review',
    done: 'done',
  },
};
const ANA = { name: 'ana-pop', account: 'ana-pop' };
const ION = { name: 'ion-radu', account: 'ion-radu' };
const BO = { name: 'bo-ionescu', account: 'bo-ionescu' };
const issue = (n: number) => `https://github.com/acme/shop/issues/${n}`;

async function readRecorded(
  options: {
    fetch?: HttpFetch;
    environment?: Record<string, string>;
    loginToken?: string;
    configuration?: ProjectConfiguration;
  } = {},
): Promise<StoreReading> {
  const source = createGitHubIssuesSource({
    fetch: options.fetch ?? replayFetch(recording),
    environment: options.environment ?? { GH_TOKEN: 'ghp-1' },
    loginToken: async () => options.loginToken,
  });
  return source(options.configuration ?? configuration);
}

async function trackerOf(options?: Parameters<typeof readRecorded>[0]) {
  const reading = await readRecorded(options);
  if (!('facts' in reading) || reading.facts.tracker === undefined) {
    throw new Error(`The GitHub Issues store gave no facts: ${JSON.stringify(reading)}`);
  }
  return reading.facts.tracker;
}

describe('the GitHub Issues store reads Features', () => {
  it('returns every issue labelled feature with its body, title, owner and link', async () => {
    const { features } = await trackerOf();

    expect(features.slice(0, 3)).toEqual([
      {
        record: 'Feature: conventions\n\nThe conventions of the project.',
        title: 'Conventions',
        owner: ANA,
        dropped: false,
        link: issue(20),
      },
      {
        record:
          'Feature: core\n\nDepends on: conventions@spec-approved\n\nThe core of the project.',
        title: 'Core',
        owner: ANA,
        dropped: false,
        link: issue(21),
      },
      {
        record: 'Feature: stores\n\nDepends on: core@spec-approved\n\nThe stores of the project.',
        title: 'Stores',
        owner: ION,
        dropped: false,
        link: issue(22),
      },
    ]);
  });

  it('hands on an issue labelled feature without a Feature line, so that it is reported and not skipped', async () => {
    const { features } = await trackerOf();

    expect(features.find(({ link }) => link === issue(24))).toEqual({
      record: 'Some notes about shipping, with no Feature line.',
      title: 'Notes on shipping',
      dropped: false,
      link: issue(24),
    });
    expect(checkSourceFacts({ tracker: { features, tickets: [], questions: [] } })).toContain(
      'A Feature record has no valid "Feature:" line: "Some notes about shipping, with no Feature line.".',
    );
  });

  it('drops a Feature whose issue was closed as not planned, and keeps one closed as completed', async () => {
    const { features } = await trackerOf();

    expect(features.find(({ link }) => link === issue(23))).toMatchObject({
      record: 'Feature: payments\n\nDropped before it started.',
      dropped: true,
    });
  });
});

describe('the GitHub Issues store reads Tickets', () => {
  it('returns the sub-issues of a Feature that are no Questions, with title, assignee and link', async () => {
    const { tickets } = await trackerOf();

    expect(tickets.map(({ link }) => link)).toEqual([
      issue(40),
      issue(30),
      issue(31),
      issue(32),
      issue(33),
    ]);
    expect(tickets[0]).toEqual({
      text: 'conventions.T1\n\nTraces to: conventions/S1',
      title: 'Parse IDs',
      status: 'in-review',
      assignee: BO,
      blockedBy: [],
      link: issue(40),
    });
  });

  it('gives the text of a Ticket with plain line ends', async () => {
    const { tickets } = await trackerOf();

    expect(tickets.find(({ link }) => link === issue(31))?.text).toBe(
      'stores.T2\n\nTraces to: stores/S16',
    );
  });

  it('does not read the issues of a Feature without a Feature line', async () => {
    const { tickets, questions } = await trackerOf();

    expect([...tickets, ...questions].map(({ link }) => link)).not.toContain(issue(24));
  });
});

describe('the triage status of a Ticket', () => {
  it.each([
    { ticket: 30, status: 'ready-for-agent' },
    { ticket: 31, status: 'needs-triage' },
    { ticket: 32, status: 'ready-for-human' },
    { ticket: 33, status: 'wontfix' },
  ])('is the triage label of the issue: $ticket is $status', async ({ ticket, status }) => {
    const { tickets } = await trackerOf();

    expect(tickets.find(({ link }) => link === issue(ticket))?.status).toBe(status);
  });

  it('is empty when no label of the issue is a name that the Project configuration gives', async () => {
    const { tickets } = await trackerOf({
      configuration: { tracker: { kind: 'github-issues', repository: 'acme/shop' } },
    });

    expect(tickets.map(({ status }) => status)).toEqual(['', '', '', '', '']);
  });
});

describe('the blockers of a Ticket', () => {
  it('come from the issue dependencies', async () => {
    const { tickets } = await trackerOf();

    expect(tickets.find(({ link }) => link === issue(31))?.blockedBy).toEqual([issue(30)]);
  });

  it('come from the Blocked by line where the dependencies are not used', async () => {
    const { tickets } = await trackerOf();

    expect(tickets.find(({ link }) => link === issue(32))?.blockedBy).toEqual([issue(31)]);
  });

  it('are none for a Ticket with neither', async () => {
    const { tickets } = await trackerOf();

    expect(tickets.find(({ link }) => link === issue(30))?.blockedBy).toEqual([]);
  });
});

describe('the GitHub Issues store reads Questions', () => {
  it('returns the sub-issues labelled question, open or answered, with who they are assigned to', async () => {
    const { questions } = await trackerOf();

    expect(questions).toEqual([
      {
        text: 'stores.Q1\n\nWhich scopes does the token need?',
        open: true,
        assignee: ANA,
        link: issue(34),
      },
      {
        text: 'stores.Q2\n\nDo we read forks?',
        open: false,
        assignee: ION,
        link: issue(35),
      },
    ]);
  });
});

describe('the facts of the GitHub Issues store', () => {
  it('are in the form that core asks for', async () => {
    const facts = { tracker: await trackerOf() };

    // The issue without a Feature line is the one thing the shared set of checks reports.
    expect(checkSourceFacts(facts)).toEqual([
      'A Feature record has no valid "Feature:" line: "Some notes about shipping, with no Feature line.".',
    ]);
  });
});

describe('signing in to GitHub', () => {
  const authorizations = async (options: Parameters<typeof readRecorded>[0]) => {
    const replay = replayFetch(recording);
    const seen = new Set<string | undefined>();
    await readRecorded({
      ...options,
      fetch: async (url, init) => {
        seen.add(init?.headers?.Authorization);
        return replay(url, init);
      },
    });
    return [...seen];
  };

  it('uses the token of the GitHub command-line login when there is one', async () => {
    expect(await authorizations({ loginToken: 'gho-login' })).toEqual(['Bearer gho-login']);
  });

  it('uses GH_TOKEN when there is no login', async () => {
    expect(await authorizations({})).toEqual(['Bearer ghp-1']);
  });

  it('says what to set when there is neither, and asks nothing of GitHub', async () => {
    let asked = 0;
    const reading = await readRecorded({
      environment: {},
      fetch: async () => {
        asked += 1;
        throw new Error('not expected');
      },
    });

    expect(asked).toBe(0);
    expect(reading).toMatchObject({
      failure: 'no-credentials',
      unavailable: expect.stringContaining('Run "gh auth login", or set GH_TOKEN'),
    });
  });
});

describe('when GitHub cannot be read', () => {
  const answering =
    (status: number): HttpFetch =>
    async () => ({
      status,
      json: async () => ({ message: 'x' }),
    });

  it.each([
    {
      status: 401,
      failure: 'no-credentials',
      says: 'GitHub rejected the token. If you use the GitHub command-line tool, run "gh auth login" again',
    },
    {
      status: 403,
      failure: 'not-allowed',
      says: 'GitHub does not let this account read the issues of acme/shop.',
    },
    {
      status: 404,
      failure: 'not-found',
      says: 'GitHub has no repository acme/shop, or this account cannot see it. Correct "repository" under "tracker" in docs/agents/issue-tracker.md',
    },
    { status: 429, failure: 'limited', says: 'GitHub limits the requests of this account' },
  ])('says why when GitHub answers $status', async ({ status, failure, says }) => {
    expect(await readRecorded({ fetch: answering(status) })).toEqual({
      failure,
      unavailable: expect.stringContaining(says),
    });
  });

  it('says that GitHub could not be reached when the request fails', async () => {
    const reading = await readRecorded({
      fetch: async () => {
        throw new Error('getaddrinfo ENOTFOUND api.github.com');
      },
    });

    expect(reading).toEqual({
      failure: 'no-network',
      unavailable: expect.stringContaining('GitHub could not be reached'),
    });
    expect(JSON.stringify(reading)).not.toContain('ENOTFOUND');
  });

  it('never prints the token', async () => {
    const reading = await readRecorded({ fetch: answering(401) });

    expect(JSON.stringify(reading)).not.toContain('ghp-1');
  });

  it('says that it reads another kind of Tracker when the Project configuration names one', async () => {
    const reading = await readRecorded({
      configuration: { tracker: { kind: 'local-markdown', folder: '.scratch' } },
    });

    expect(reading).toEqual({
      unavailable: expect.stringContaining('Tracker of kind "github-issues"'),
    });
  });
});

describe('registering the GitHub Issues store', () => {
  it('registers it for the Trackers of kind github-issues, and only for them', () => {
    const registry = createSourceRegistry();

    registerGitHubIssuesSource(registry, {
      fetch: replayFetch(recording),
      environment: {},
      loginToken: async () => undefined,
    });

    expect(registry.findAsync('tracker', 'github-issues')).toBeTypeOf('function');
    expect(registry.findAsync('tracker', 'jira')).toBeUndefined();
  });
});

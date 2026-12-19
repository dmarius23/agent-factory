import type { AsyncStoreSource, SourceRegistry, StoreReading } from '../cli/source-registry.js';
import { parseArtifact } from '../conventions/index.js';
import type { PersonFacts, QuestionFacts, TicketFacts, TrackerFacts } from '../core/index.js';
import { noCredentials, refusal } from './failures.js';
import type { Unavailable } from './failures.js';
import {
  API,
  NO_CREDENTIAL,
  allOf,
  githubToken,
  headers as githubHeaders,
} from './spec-pull-requests.js';
import type { GitHubOptions } from './spec-pull-requests.js';

/** The issue of GitHub as far as the store reads it. */
export interface GitHubIssue {
  number: number;
  title?: string;
  state?: string;
  state_reason?: string | null;
  body?: string | null;
  html_url?: string;
  labels?: ({ name?: string } | string)[];
  assignee?: { login?: string } | null;
  pull_request?: unknown;
}

/** GitHub refused or could not be asked: `reading` says why, in words that say what to do. */
export class IssuesRefused extends Error {
  constructor(
    readonly reading: Unavailable,
    readonly status: number,
  ) {
    super(reading.unavailable);
  }
}

/** Asks GitHub for something that is read. Throws `IssuesRefused` when GitHub says no. */
export type IssuesGet = <Answer>(path: string) => Promise<Answer>;

export const FEATURE_LABEL = 'feature';
export const QUESTION_LABEL = 'question';
const FEATURE_LINE = /^Feature:\s/;
const BLOCKED_BY = /^Blocked by:[^\S\n]*(.+)$/m;

/** What a read of GitHub was about, to word the reason when GitHub says no. Without it, the issues of the Tracker. */
export interface ReadSubject {
  of: string;
  under: string;
}

export function issuesGet(
  options: GitHubOptions,
  token: string,
  repository: string,
  subject: ReadSubject = { of: 'issues', under: 'tracker' },
): IssuesGet {
  return async <Answer>(path: string): Promise<Answer> => {
    const answer = await options.fetch(`${API}/repos/${repository}${path}`, {
      method: 'GET',
      headers: githubHeaders(token),
    });
    if (answer.status !== 200) {
      throw new IssuesRefused(
        refusal('GitHub', answer.status, { kind: 'repository', key: repository, ...subject }),
        answer.status,
      );
    }
    return (await answer.json()) as Answer;
  };
}

/** What a read gives when GitHub cannot be asked or says no. Nothing of what GitHub said, which might hold a secret. */
export function whyNotRead(error: unknown): Unavailable {
  if (error instanceof IssuesRefused) return error.reading;
  return {
    failure: 'no-network',
    unavailable: 'GitHub could not be reached. Check the network and run the tool again.',
  };
}

/** The issues labelled `feature`, closed ones too. A pull request that carries the label is no Feature. */
export async function featureIssues(get: IssuesGet, pageSize: number): Promise<GitHubIssue[]> {
  const found = await allOf<GitHubIssue>(
    get,
    `/issues?labels=${FEATURE_LABEL}&state=all`,
    pageSize,
  );
  return found.filter((issue) => issue.pull_request === undefined);
}

export function textOf(issue: GitHubIssue): string {
  return (issue.body ?? '').replace(/\r\n?/g, '\n').trim();
}

/** Whether the body of the issue opens with a `Feature:` line. */
export function hasFeatureLine(issue: GitHubIssue): boolean {
  return FEATURE_LINE.test(textOf(issue));
}

/** The short name a Feature issue gives its Feature, when its body opens with a valid `Feature:` line. */
export function featureNameOf(issue: GitHubIssue): string | undefined {
  return parseArtifact(textOf(issue), 'feature-record').ids.find(({ kind }) => kind === 'feature')
    ?.id;
}

function labelsOf(issue: GitHubIssue): string[] {
  return (issue.labels ?? []).flatMap((label) => {
    const name = typeof label === 'string' ? label : label.name;
    return name === undefined ? [] : [name];
  });
}

export function hasLabel(issue: GitHubIssue, label: string): boolean {
  return labelsOf(issue).includes(label);
}

function personOf<Key extends string>(
  key: Key,
  user: { login?: string } | null | undefined,
): { [K in Key]?: PersonFacts } {
  if (user?.login === undefined) return {};
  return { [key]: { name: user.login, account: user.login } } as { [K in Key]?: PersonFacts };
}

/**
 * The GitHub Issues source: reads the Features (issues labelled `feature`), their Tickets (the
 * sub-issues) and their Questions (the sub-issues labelled `question`) of the repository of the
 * Project configuration, with the person's own GitHub login or token.
 */
export function createGitHubIssuesSource(options: GitHubOptions): AsyncStoreSource {
  return async (configuration): Promise<StoreReading> => {
    const { tracker } = configuration;
    if (tracker?.kind !== 'github-issues') {
      return {
        unavailable:
          'The GitHub Issues store reads a Tracker of kind "github-issues", and this Project configuration names another kind.',
      };
    }
    const token = await githubToken(options);
    if (token === undefined) return noCredentials('GitHub', NO_CREDENTIAL);

    try {
      const get = issuesGet(options, token, tracker.repository);
      const pageSize = options.pageSize ?? 100;
      const issues = await featureIssues(get, pageSize);
      const statusNames = new Set(Object.values(configuration.ticketStatusNames ?? {}));

      const tickets: TicketFacts[] = [];
      const questions: QuestionFacts[] = [];
      const withBlockerLines: { index: number; line: string }[] = [];
      for (const feature of issues.filter(hasFeatureLine)) {
        const subIssues = await allOf<GitHubIssue>(
          get,
          `/issues/${feature.number}/sub_issues`,
          pageSize,
        );
        for (const sub of subIssues) {
          const link = linkOf(sub, tracker.repository);
          if (hasLabel(sub, QUESTION_LABEL)) {
            questions.push({
              text: textOf(sub),
              open: sub.state !== 'closed',
              ...personOf('assignee', sub.assignee),
              link,
            });
            continue;
          }
          const blockers = await blockedByDependencies(get, sub, pageSize);
          const line = BLOCKED_BY.exec(textOf(sub))?.[1];
          if (blockers.length === 0 && line !== undefined) {
            withBlockerLines.push({ index: tickets.length, line });
          }
          tickets.push({
            text: textOf(sub),
            title: sub.title ?? '',
            status: labelsOf(sub).find((label) => statusNames.has(label)) ?? '',
            ...personOf('assignee', sub.assignee),
            blockedBy: blockers.map((blocker) => linkOf(blocker, tracker.repository)),
            link,
          });
        }
      }
      resolveBlockerLines(tickets, withBlockerLines);

      const facts: TrackerFacts = {
        // Every issue labelled `feature` is handed on: `core` reports the ones without a valid Feature line.
        features: issues.map((issue) => ({
          record: textOf(issue),
          title: issue.title ?? '',
          ...personOf('owner', issue.assignee),
          dropped: issue.state === 'closed' && issue.state_reason === 'not_planned',
          link: linkOf(issue, tracker.repository),
        })),
        tickets,
        questions,
      };
      return { facts: { tracker: facts } };
    } catch (error) {
      return whyNotRead(error);
    }
  };
}

/** Registers the GitHub Issues source for the Trackers of kind `github-issues`. */
export function registerGitHubIssuesSource(registry: SourceRegistry, options: GitHubOptions): void {
  registry.registerAsync('tracker', 'github-issues', createGitHubIssuesSource(options));
}

export function linkOf(issue: GitHubIssue, repository: string): string {
  return issue.html_url ?? `https://github.com/${repository}/issues/${issue.number}`;
}

/** The issues that block this one in the dependencies of GitHub. None where the repository does not use them. */
async function blockedByDependencies(
  get: IssuesGet,
  issue: GitHubIssue,
  pageSize: number,
): Promise<GitHubIssue[]> {
  try {
    return await allOf<GitHubIssue>(
      get,
      `/issues/${issue.number}/dependencies/blocked_by`,
      pageSize,
    );
  } catch (error) {
    if (error instanceof IssuesRefused && error.status === 404) return [];
    throw error;
  }
}

/**
 * Sets the blockers of the Tickets that have a `Blocked by:` line and no dependencies. The line
 * names Tickets by their Ticket ID or by their issue number, such as `stores.T2` or `#31`. A name
 * that is no Ticket read here blocks nothing: `core` has no link to check it against.
 */
function resolveBlockerLines(
  tickets: TicketFacts[],
  lines: { index: number; line: string }[],
): void {
  const byName = new Map<string, string>();
  for (const ticket of tickets) {
    const id = parseArtifact(ticket.text, 'ticket').ids.find(({ kind }) => kind === 'ticket')?.id;
    if (id !== undefined) byName.set(id, ticket.link);
    const number = /\/issues\/(\d+)$/.exec(ticket.link)?.[1];
    if (number !== undefined) byName.set(`#${number}`, ticket.link);
  }
  for (const { index, line } of lines) {
    const ticket = tickets[index];
    if (ticket === undefined) continue;
    ticket.blockedBy = line
      .split(/[\s,]+/)
      .flatMap((name) => byName.get(name) ?? [])
      .filter((link, at, all) => all.indexOf(link) === at);
  }
}

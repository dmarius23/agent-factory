import type { ParsedArtifact } from '../conventions/index.js';
import type { AcceptedCommitsFacts, CommitFacts } from './facts.js';
import type { RuleProblem } from './snapshot.js';

/**
 * A commit that a person cleared in the accepted-commits file, with the Ticket it belongs to or
 * the reason it needs none. Exactly one of `ticket` and `reason` is there.
 */
export interface AcceptedCommit {
  /** The ID of the commit. */
  commit: string;
  message: string;
  /** The name of the author. Left out when the code does not say. */
  author?: string;
  /** When the commit was made. Left out when the code does not say. */
  date?: string;
  /** The Ticket ID the commit belongs to. */
  ticket?: string;
  /** Why the commit needs no Ticket. */
  reason?: string;
  /** The link of the commit. */
  link: string;
}

/**
 * What is wrong with a line of the accepted-commits file that the parser could read. Its artifact
 * is the commit as the line writes it, or the Ticket ID for an unknown Ticket; its link is the
 * link of the file. A line the parser could not read is a problem of the parser.
 */
export type AcceptedCommitProblem = RuleProblem<
  | 'accepted-commit-unknown-commit'
  | 'accepted-commit-ambiguous-commit'
  | 'accepted-commit-unknown-ticket'
>;

/** What the accepted-commits file says about one commit. */
export interface Acceptance {
  /** The Ticket IDs the commit was accepted with, in the order written. */
  tickets: string[];
  /** The reason the commit needs no Ticket. Left out when no line gives one. */
  reason?: string;
}

/** The acceptances that could be used, by the ID of the commit, and the problems of the lines that could not. */
export interface AcceptedCommits {
  byCommit: ReadonlyMap<string, Acceptance>;
  problems: AcceptedCommitProblem[];
}

/**
 * Reads the accepted-commits file. A line is used when its commit is one commit of the code, by
 * its full ID or by a prefix that fits no other commit, and, when it names a Ticket, when the
 * Tracker has that Ticket. Any other line is a problem and clears nothing.
 */
export function acceptedCommitsOf(
  file: AcceptedCommitsFacts | undefined,
  commits: readonly { id: string }[],
  ticketIds: ReadonlySet<string>,
  parse: (text: string, link: string) => ParsedArtifact,
): AcceptedCommits {
  const byCommit = new Map<string, Acceptance>();
  const problems: AcceptedCommitProblem[] = [];
  if (file === undefined) return { byCommit, problems };
  const problem = (
    code: AcceptedCommitProblem['code'],
    artifact: string,
    message: string,
  ): void => {
    problems.push({ code, severity: 'warning', artifact, message, link: file.link });
  };
  const ids = commits.map(({ id }) => id.toLowerCase());
  for (const line of parse(file.text, file.link).lines) {
    if (line.kind !== 'accepted-commit') continue;
    const written = line.commit.toLowerCase();
    const matching = ids.filter((id) => id === written);
    const fitting = matching.length > 0 ? matching : ids.filter((id) => id.startsWith(written));
    const found = [...new Set(fitting)];
    if (found.length === 0) {
      problem(
        'accepted-commit-unknown-commit',
        line.commit,
        `The accepted-commits file names the commit ${line.commit}, and the code has no commit with that ID. Correct the commit ID in the line, or remove the line.`,
      );
      continue;
    }
    const [id] = found;
    if (found.length > 1 || id === undefined) {
      problem(
        'accepted-commit-ambiguous-commit',
        line.commit,
        `The accepted-commits file names the commit ${line.commit}, and more than one commit starts with those characters. Write more characters of the commit ID, or the whole ID.`,
      );
      continue;
    }
    if (line.ticket !== undefined && !ticketIds.has(line.ticket)) {
      problem(
        'accepted-commit-unknown-ticket',
        line.ticket,
        `The accepted-commits file accepts the commit ${line.commit} with ${line.ticket}, and the Tracker has no Ticket with that ID. Correct the Ticket ID in the line, or write the Ticket in the Tracker if it is missing.`,
      );
      continue;
    }
    const acceptance = byCommit.get(id) ?? { tickets: [] };
    if (line.ticket !== undefined && !acceptance.tickets.includes(line.ticket)) {
      acceptance.tickets.push(line.ticket);
    }
    if (line.reason !== undefined && acceptance.reason === undefined) {
      acceptance.reason = line.reason;
    }
    byCommit.set(id, acceptance);
  }
  return { byCommit, problems };
}

/**
 * How the file accepts the commit for one Feature: with a Ticket of that Feature, or else with a
 * reason, which accepts it for every Feature. Nothing when it does not.
 */
export function acceptanceFor(
  acceptance: Acceptance | undefined,
  feature: string,
): { ticket: string } | { reason: string } | undefined {
  if (acceptance === undefined) return undefined;
  const ticket = acceptance.tickets.find((id) => id.split('.')[0] === feature);
  if (ticket !== undefined) return { ticket };
  return acceptance.reason === undefined ? undefined : { reason: acceptance.reason };
}

/** The ID of a commit: its own, or the last part of its link. */
export const commitIdOf = (commit: CommitFacts): string =>
  commit.id ?? commit.link.split('/').pop() ?? commit.link;

/** Whether a commit ID is the one written: the same in full, or the written one is a prefix of at least 7 characters. */
export const commitIdMatches = (id: string, written: string): boolean =>
  id === written || (written.length >= 7 && id.startsWith(written));

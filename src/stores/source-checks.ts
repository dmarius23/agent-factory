import { parseArtifact } from '../conventions/index.js';
import type { Sources } from '../core/index.js';

const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;

/**
 * The shared set of checks that every source of facts must pass, a store as well as the in-memory
 * sources of `core`, so that all of them supply facts in the same form. Gives what is wrong, one
 * sentence each, and nothing when the facts are in the form `core` asks for.
 */
export function checkSourceFacts(facts: Partial<Omit<Sources, 'unreadable'>>): string[] {
  const wrong: string[] = [];
  const link = (what: string, value: string): void => {
    if (!/^https?:\/\/\S+$/.test(value))
      wrong.push(`${what} has no link that opens it: "${value}".`);
  };
  const time = (what: string, value: string): void => {
    if (!ISO_UTC.test(value))
      wrong.push(`${what} has a time that is not ISO 8601 in UTC: "${value}".`);
  };

  const { tracker, specStore, approvals, code } = facts;
  const names = new Set<string>();
  for (const feature of tracker?.features ?? []) {
    const parsed = parseArtifact(feature.record, 'feature-record');
    const name = parsed.ids.find(({ kind }) => kind === 'feature')?.id;
    if (name === undefined) {
      wrong.push(`A Feature record has no valid "Feature:" line: "${firstLine(feature.record)}".`);
    } else if (names.has(name)) {
      wrong.push(`The Feature "${name}" is given twice.`);
    } else {
      names.add(name);
    }
    if (feature.title === '') wrong.push(`The Feature "${name ?? '?'}" has no title.`);
    if (typeof feature.dropped !== 'boolean')
      wrong.push(`The Feature "${name ?? '?'}" does not say whether it was dropped.`);
    link(`The Feature "${name ?? '?'}"`, feature.link);
  }
  for (const ticket of tracker?.tickets ?? []) {
    const id = parseArtifact(ticket.text, 'ticket').ids.find(({ kind }) => kind === 'ticket')?.id;
    const what = `The Ticket "${id ?? firstLine(ticket.text)}"`;
    if (id === undefined) wrong.push(`${what} does not open with its Ticket ID.`);
    else if (!names.has(id.split('.')[0] ?? ''))
      wrong.push(`${what} belongs to no Feature that was given.`);
    if (ticket.title === '') wrong.push(`${what} has no title.`);
    if (ticket.status === '') wrong.push(`${what} has no status.`);
    link(what, ticket.link);
    ticket.blockedBy.forEach((blocker) => link(`${what} names a blocker, which`, blocker));
  }
  for (const question of tracker?.questions ?? []) {
    const id = parseArtifact(question.text, 'question').ids.find(
      ({ kind }) => kind === 'question',
    )?.id;
    if (id === undefined)
      wrong.push(`The Question "${firstLine(question.text)}" does not open with its Question ID.`);
    link(`The Question "${id ?? '?'}"`, question.link);
  }
  for (const spec of specStore?.specs ?? []) {
    const what = `The Spec of "${spec.feature}"`;
    if (spec.version === '') wrong.push(`${what} has no version.`);
    time(what, spec.editedAt);
    link(what, spec.link);
    const sourceLine = parseArtifact(spec.text, 'spec').lines.find(
      (line) => line.kind === 'source',
    );
    const stated = sourceLine?.kind === 'source' ? sourceLine.origin : undefined;
    if (spec.origin !== undefined && spec.origin !== 'extracted' && spec.origin !== 'written') {
      wrong.push(
        `${what} says it was "${String(spec.origin)}", and it is either extracted or written.`,
      );
    } else if (spec.origin !== stated) {
      wrong.push(
        `${what} says it was ${spec.origin ?? 'neither extracted nor written'}, and its Source line says ${stated ?? 'nothing readable'}.`,
      );
    }
  }
  if (specStore?.inventory !== undefined) {
    const { inventory } = specStore;
    if (inventory.version === '') wrong.push('The inventory has no version.');
    link('The inventory', inventory.link);
  }
  for (const entry of approvals?.features ?? []) {
    const what = `The approvals of "${entry.feature}"`;
    if (entry.specSubmitted !== undefined) {
      time(what, entry.specSubmitted.at);
      link(what, entry.specSubmitted.link);
    }
    for (const approval of [...entry.specApprovals, ...entry.breakdownApprovals]) {
      time(what, approval.at);
      link(what, approval.link);
    }
  }
  for (const commit of code?.commits ?? []) {
    link('A commit', commit.link);
    const what = `The commit "${firstLine(commit.message)}"`;
    if (commit.id === '') wrong.push(`${what} has an ID that is empty.`);
    if (commit.merge !== undefined && commit.merge !== true)
      wrong.push(
        `${what} says "${String(commit.merge)}" for whether it is a merge, and it is true or left out.`,
      );
    if (commit.pullRequest?.title === '') wrong.push(`${what} has a pull request without a title.`);
    if (commit.pullRequest?.branch === '')
      wrong.push(`${what} has a pull request without a branch name.`);
    if (commit.date !== undefined) time(what, commit.date);
    for (const path of commit.paths ?? []) {
      if (isNotRelative(path)) {
        wrong.push(
          `${what} touches "${path}", a path that is not relative to the root of the repository.`,
        );
      }
    }
  }
  for (const file of code?.files ?? []) {
    if (isNotRelative(file)) {
      wrong.push(
        `The file "${file}" on the default branch is not a path relative to the root of the repository.`,
      );
    }
  }
  if (code?.driftSince === '') wrong.push('The baseline of drift is empty.');
  if (code?.acceptedCommits !== undefined)
    link('The accepted-commits file', code.acceptedCommits.link);
  for (const branch of code?.unmergedBranches ?? [])
    link(`The branch "${branch.name}"`, branch.link);
  for (const pullRequest of code?.openPullRequests ?? [])
    link(`The pull request "${pullRequest.title}"`, pullRequest.link);
  return wrong;
}

function isNotRelative(path: string): boolean {
  return (
    path === '' || path.startsWith('/') || path.includes('\\') || path.split('/').includes('..')
  );
}

function firstLine(text: string): string {
  return text.split('\n')[0] ?? '';
}

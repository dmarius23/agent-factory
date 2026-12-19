import type { CodeFacts } from './facts.js';

/**
 * A piece of work in git that cites an invented Ticket: a branch or a commit that is not merged,
 * an open pull request, or a commit on the default branch.
 */
export type InventedWork =
  | 'unmerged-branch'
  | 'unmerged-commit'
  | 'open-pull-request'
  | 'commit-on-default-branch';

const REPOSITORY = 'https://github.com/acme/shop';

/**
 * Adds invented work to the facts of the code. Every piece of work cites its Ticket the way the
 * conventions ask for: the Ticket ID opens the branch name, the commit message and the title of
 * the pull request.
 */
export function workInventor(
  code: CodeFacts,
): (ticketId: string, title: string, work: readonly InventedWork[]) => void {
  let commits = 0;
  let pullRequests = 0;
  const commit = (message: string, onDefaultBranch: boolean): void => {
    const hash = (0x1a2b3c0 + ++commits).toString(16);
    code.commits.push({ message, onDefaultBranch, link: `${REPOSITORY}/commit/${hash}` });
  };

  return (ticketId, title, work) => {
    for (const piece of work) {
      if (piece === 'unmerged-branch') {
        const name = `${ticketId}-${title.toLowerCase().replaceAll(/[^a-z0-9]+/g, '-')}`;
        code.unmergedBranches.push({ name, link: `${REPOSITORY}/tree/${name}` });
      } else if (piece === 'open-pull-request') {
        code.openPullRequests.push({
          title: `${ticketId} ${title}`,
          reviewers: [{ name: 'Ion Radu', account: 'ionradu' }],
          link: `${REPOSITORY}/pull/${++pullRequests}`,
        });
      } else {
        commit(`${ticketId} ${title}`, piece === 'commit-on-default-branch');
      }
    }
  };
}

import type { AsyncStoreSource, SourceRegistry, StoreReading } from '../cli/source-registry.js';
import type {
  FeatureApprovalFacts,
  InventoryFacts,
  PersonFacts,
  RequirementsListFacts,
  SpecFacts,
} from '../core/index.js';
import { originOfSpec } from './spec-origin.js';
import { breakdownApprovalsOf } from './breakdown-approvals.js';
import {
  NO_CREDENTIAL,
  Refused,
  allOf,
  featureOfSpecPath,
  githubGet,
  githubToken,
  pullsChangingSpecs,
} from './spec-pull-requests.js';
import type { GitHubOptions, Review } from './spec-pull-requests.js';

/** What the repository-files store needs from the machine it runs on. Tests give it a small repository and a replay of a recording. */
export interface RepositorySpecStoreOptions extends GitHubOptions {
  /** Runs `git` in the local clone and gives what it printed. It rejects when git fails. */
  git: (args: string[]) => Promise<string>;
  /** The time now in milliseconds. Without it, the clock. */
  now?: () => number;
  /** The name of the remote whose branches are read. Without it, `origin`. */
  remote?: string;
}

const ONE_MINUTE = 60_000;
const FIELD = '\u001f';

/**
 * The repository-files source: reads one markdown file per Feature from the configured folder of
 * the default branch, as it is on the remote after a fetch, and the requirements file. The
 * version of a Spec is the last commit that changed its file. Pull requests that change a Spec
 * give the approvals: an open one is a submission, an approving review followed by the merge is
 * an approval of the version that was merged. It only runs commands that read.
 */
export function createRepositorySpecSource(options: RepositorySpecStoreOptions): AsyncStoreSource {
  const now = options.now ?? (() => Date.now());
  const remote = options.remote ?? 'origin';
  let lastFetch: number | undefined;

  return async (configuration): Promise<StoreReading> => {
    const { specStore, code } = configuration;
    if (specStore?.kind !== 'repository-files') {
      return {
        unavailable:
          'The repository-files store reads a Spec store of kind "repository-files", and this Project configuration names another kind.',
      };
    }
    if (code?.gitHost !== 'github') {
      return {
        unavailable:
          'The Specs in repository files need the code of the Project on GitHub: add the "code" block (git-host, repository, default-branch) to docs/agents/issue-tracker.md.',
      };
    }
    const { repository, defaultBranch } = code;
    const token = await githubToken(options);
    if (token === undefined) return { unavailable: NO_CREDENTIAL };

    try {
      if (lastFetch === undefined || now() - lastFetch >= ONE_MINUTE) {
        lastFetch = now();
        try {
          await options.git(['fetch', '--prune', '--no-tags', '--no-recurse-submodules', remote]);
        } catch {
          // No network: what the last fetch left is read, and the next read tries again.
        }
      }
      const ref = `refs/remotes/${remote}/${defaultBranch}`;
      try {
        await options.git(['rev-parse', '--verify', '--quiet', ref]);
      } catch {
        return {
          unavailable: `The local clone has no copy of the branch "${defaultBranch}" of the remote "${remote}". Check "default-branch" under "code" in docs/agents/issue-tracker.md, and that the remote "${remote}" is the repository ${repository}.`,
        };
      }

      const base = `https://github.com/${repository}/blob/${defaultBranch}`;
      const folder = specStore.folder.replace(/\/+$/, '');
      const listing = await options.git([
        'ls-tree',
        '-r',
        '-z',
        '--name-only',
        ref,
        '--',
        `${folder}/`,
      ]);
      const files = listing
        .split('\0')
        .map((path) => [path, featureOfSpecPath(folder, path)] as const)
        .filter((entry): entry is readonly [string, string] => entry[1] !== undefined);
      if (files.length === 0) {
        return {
          unavailable: `The folder "${folder}" holds no Spec on the branch "${defaultBranch}": a Spec is a file such as ${folder}/payments.md, named after its Feature. Correct "folder" under "spec-store" in docs/agents/issue-tracker.md, or push the Specs.`,
        };
      }

      const get = githubGet(options, token, repository);
      const pageSize = options.pageSize ?? 100;
      const people = new Map<string, Promise<PersonFacts>>();
      const personOf = (sha: string, name: string): Promise<PersonFacts> => {
        const known = people.get(sha);
        if (known !== undefined) return known;
        const looked = get<{ author?: { login?: string } | null }>(`/commits/${sha}`)
          .then((commit): PersonFacts => ({ name, account: commit.author?.login ?? name }))
          .catch((): PersonFacts => ({ name, account: name }));
        people.set(sha, looked);
        return looked;
      };

      const specs: SpecFacts[] = [];
      for (const [path, feature] of files) {
        const text = await options.git(['show', `${ref}:${path}`]);
        const [version = '', name = '', committed = ''] = (
          await options.git(['log', '-1', `--format=%H${FIELD}%an${FIELD}%cI`, ref, '--', path])
        )
          .trim()
          .split(FIELD);
        specs.push({
          feature,
          text,
          ...originOfSpec(text),
          version,
          editedAt: utc(committed),
          editedBy: await personOf(version, name),
          link: `${base}/${path}`,
        });
      }

      let requirements: RequirementsListFacts | undefined;
      if (specStore.requirementsFile !== undefined) {
        try {
          requirements = {
            text: await options.git(['show', `${ref}:${specStore.requirementsFile}`]),
            link: `${base}/${specStore.requirementsFile}`,
          };
        } catch {
          return {
            unavailable: `The branch "${defaultBranch}" has no file "${specStore.requirementsFile}". Correct "requirements-file" under "spec-store" in docs/agents/issue-tracker.md, or leave it out when the Project has no list of Requirements.`,
          };
        }
      }

      let inventory: InventoryFacts | undefined;
      if (specStore.inventoryFile !== undefined) {
        const path = specStore.inventoryFile;
        // A file that does not exist yet is not a failure: /coverage-check writes it on its first run.
        // A failure of git itself is, and rejects as it does for the Specs.
        const listed = await options.git(['ls-tree', '--name-only', ref, '--', path]);
        if (listed.trim() !== '') {
          const inventoryText = await options.git(['show', `${ref}:${path}`]);
          const last = await options.git(['log', '-1', '--format=%H', ref, '--', path]);
          inventory = { text: inventoryText, version: last.trim(), link: `${base}/${path}` };
        }
      }
      const specStoreFacts = {
        specs,
        ...(inventory ? { inventory } : {}),
        ...(requirements ? { requirements } : {}),
      };

      const approvals = new Map<string, FeatureApprovalFacts>();
      const entryOf = (feature: string): FeatureApprovalFacts => {
        const known = approvals.get(feature) ?? {
          feature,
          specApprovals: [],
          breakdownApprovals: [],
        };
        approvals.set(feature, known);
        return known;
      };
      const open = await pullsChangingSpecs(get, folder, 'open', pageSize);
      for (const { pull, features } of open) {
        for (const feature of features) {
          const entry = entryOf(feature);
          const at = utc(pull.created_at);
          if (entry.specSubmitted === undefined || entry.specSubmitted.at < at) {
            entry.specSubmitted = { at, link: pull.html_url ?? '' };
          }
        }
      }
      const merged = await pullsChangingSpecs(get, folder, 'closed', pageSize);
      for (const { pull, features } of merged) {
        const approver = await approverOf(
          await allOf<Review>(get, `/pulls/${pull.number}/reviews`, pageSize),
        );
        if (approver === undefined) continue;
        for (const feature of features) {
          // A Spec that was approved was submitted: the pull request was opened to have it approved.
          const entry = entryOf(feature);
          const opened = utc(pull.created_at);
          if (entry.specSubmitted === undefined || entry.specSubmitted.at < opened) {
            entry.specSubmitted = { at: opened, link: pull.html_url ?? '' };
          }
          const path = files.find(([, name]) => name === feature)?.[0] ?? `${folder}/${feature}.md`;
          entryOf(feature).specApprovals.push({
            by: { name: approver, account: approver },
            at: utc(pull.merged_at ?? undefined),
            version: await versionMerged(options.git, pull.merge_commit_sha, path),
            link: pull.html_url ?? '',
          });
        }
      }
      // The breakdown is approved where the Tracker records it, whichever Tracker the project uses.
      const breakdown = await breakdownApprovalsOf(options, configuration);
      if (breakdown !== undefined && 'unavailable' in breakdown) {
        // The Specs were read: only the approvals, which the Tracker keeps in part, are missing.
        return {
          facts: { specStore: specStoreFacts },
          unreadable: [
            { source: 'approvals', reason: breakdown.unavailable, failure: breakdown.failure },
          ],
        };
      }
      for (const { feature, breakdownApprovals } of breakdown?.features ?? []) {
        entryOf(feature).breakdownApprovals.push(...breakdownApprovals);
      }
      return {
        facts: {
          specStore: specStoreFacts,
          approvals: { features: [...approvals.values()] },
        },
      };
    } catch (error) {
      if (error instanceof Refused) return { unavailable: error.message };
      return {
        unavailable:
          'The Specs could not be read: GitHub could not be reached or git failed. Check the network, that the project folder is a clone of the repository, and run the tool again.',
      };
    }
  };
}

/** Registers the repository-files source for the Spec stores of kind `repository-files`. */
export function registerRepositorySpecSource(
  registry: SourceRegistry,
  options: RepositorySpecStoreOptions,
): void {
  registry.registerAsync('spec-store', 'repository-files', createRepositorySpecSource(options));
}

/**
 * Who approved a pull request: the reviewer whose last review is an approval, the latest one if
 * several are. Nobody, when a reviewer's last review still asks for changes.
 */
export function approverOf(reviews: Review[]): string | undefined {
  const last = new Map<string, Review>();
  for (const review of reviews) {
    const login = review.user?.login;
    if (login === undefined) continue;
    if (review.state === 'APPROVED' || review.state === 'CHANGES_REQUESTED') {
      last.set(login, review);
    } else if (review.state === 'DISMISSED') {
      last.delete(login);
    }
  }
  const decisions = [...last.entries()];
  if (decisions.some(([, review]) => review.state === 'CHANGES_REQUESTED')) return undefined;
  return decisions.sort(([, a], [, b]) =>
    (b.submitted_at ?? '').localeCompare(a.submitted_at ?? ''),
  )[0]?.[0];
}

/** The version of the Spec that the merge brought in: the last commit that changed the file up to the merge. */
async function versionMerged(
  git: RepositorySpecStoreOptions['git'],
  merge: string | null | undefined,
  path: string,
): Promise<string> {
  if (!merge) return '';
  try {
    const found = (await git(['log', '-1', '--format=%H', merge, '--', path])).trim();
    return found === '' ? merge : found;
  } catch {
    return merge;
  }
}

/** A time as ISO 8601 in UTC without fractions of a second. */
export function utc(time: string | undefined): string {
  const date = new Date(time ?? '');
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

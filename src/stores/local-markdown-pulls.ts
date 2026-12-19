import { allOf } from './spec-pull-requests.js';
import type { Pull } from './spec-pull-requests.js';
import type { IssuesGet } from './github-issues-store.js';

/** The pull request of GitHub as far as the local markdown store reads it. */
export interface LocalPull extends Pull {
  head?: { sha?: string };
}

/** A file a pull request changes. */
export interface PullFile {
  filename?: string;
  status?: string;
  blob_url?: string;
  /** The change as a unified diff. GitHub leaves it out for a file that is too large. */
  patch?: string;
}

/** What the files of the Tracker live under: the folder of the Project configuration, without its slashes at the ends. */
export function folderOf(folder: string): string {
  return folder.replace(/^(?:\.\/)+/, '').replace(/\/+$/, '');
}

/**
 * The pull requests of a state that change a file under the folder of the Tracker, each with those
 * files. Closed pull requests that were not merged are left out.
 */
export async function pullsWithFiles(
  get: IssuesGet,
  state: 'open' | 'closed',
  folder: string,
  pageSize: number,
): Promise<{ pull: LocalPull; files: (PullFile & { filename: string })[] }[]> {
  const found: { pull: LocalPull; files: (PullFile & { filename: string })[] }[] = [];
  for (const pull of await allOf<LocalPull>(get, `/pulls?state=${state}`, pageSize)) {
    if (state === 'closed' && !pull.merged_at) continue;
    const files = (await allOf<PullFile>(get, `/pulls/${pull.number}/files`, pageSize)).filter(
      (file): file is PullFile & { filename: string } =>
        file.filename?.startsWith(`${folder}/`) === true,
    );
    if (files.length > 0) found.push({ pull, files });
  }
  return found;
}

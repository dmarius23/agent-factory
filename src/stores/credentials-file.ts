/** The git-ignored file where a person may keep credentials, as `NAME=value` lines. */
export const CREDENTIALS_FILE = '.agent-factory/credentials';

/** The only names the tool takes from the file. */
const NAMES = [
  'ATLASSIAN_EMAIL',
  'ATLASSIAN_API_TOKEN',
  'ATLASSIAN_CLOUD_ID',
  'GH_TOKEN',
  'GITHUB_TOKEN',
] as const;

/** What the tool needs from the machine to load the file. */
export interface CredentialsFileAccess {
  /** The text of a file of the project by its path from the root, or nothing when there is none. */
  readFile: (path: string) => string | undefined;
  /** Whether git ignores the path. A file that is not ignored could be committed, so it is not read. */
  isGitIgnored: (path: string) => boolean;
}

/**
 * The environment with the credentials of the file added. A variable that is set in the environment
 * wins. A file that git does not ignore is not read: nothing secret comes from a file that could be
 * committed. The notes say what was skipped and never hold a value of the file.
 */
export function environmentWithCredentialsFile(
  environment: Record<string, string | undefined>,
  access: CredentialsFileAccess,
): { environment: Record<string, string | undefined>; notes: string[] } {
  const text = access.readFile(CREDENTIALS_FILE);
  if (text === undefined) return { environment, notes: [] };
  if (!access.isGitIgnored(CREDENTIALS_FILE)) {
    return {
      environment,
      notes: [
        `The file ${CREDENTIALS_FILE} was not read: git does not ignore it, so it could be committed with its secrets. Add ".agent-factory/" to .gitignore (and remove the file from git if it is tracked).`,
      ],
    };
  }
  const fromFile: Record<string, string> = {};
  const notes: string[] = [];
  text.split(/\r?\n/).forEach((raw, index) => {
    const line = raw.trim();
    if (line === '' || line.startsWith('#')) return;
    const match = /^(?:export\s+)?([A-Z][A-Z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (match === null) {
      notes.push(`Line ${index + 1} of ${CREDENTIALS_FILE} is not NAME=value, so it was skipped.`);
      return;
    }
    const [, name = '', value = ''] = match;
    if (!(NAMES as readonly string[]).includes(name)) return;
    fromFile[name] = value.replace(/^(["'])(.*)\1$/, '$2');
  });
  return { environment: { ...fromFile, ...environment }, notes };
}

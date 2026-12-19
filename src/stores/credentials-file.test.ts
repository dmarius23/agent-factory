import { describe, expect, it } from 'vitest';
import { CREDENTIALS_FILE, environmentWithCredentialsFile } from './credentials-file.js';

const file = [
  '# my credentials',
  'ATLASSIAN_EMAIL=ana@example.com',
  'export ATLASSIAN_API_TOKEN="tok-file"',
  "GH_TOKEN='gh-file'",
  'SOMETHING_ELSE=ignored',
  '',
].join('\n');

const files = (text: string | undefined, ignored = true) => ({
  readFile: (path: string) => (path === CREDENTIALS_FILE ? text : undefined),
  isGitIgnored: (path: string) => path === CREDENTIALS_FILE && ignored,
});

describe('the credentials file in .agent-factory', () => {
  it('lives in the folder .agent-factory, which is git-ignored', () => {
    expect(CREDENTIALS_FILE).toBe('.agent-factory/credentials');
  });

  it('gives the credentials it holds to the environment, and nothing else it holds', () => {
    const { environment, notes } = environmentWithCredentialsFile({}, files(file));

    expect(environment).toEqual({
      ATLASSIAN_EMAIL: 'ana@example.com',
      ATLASSIAN_API_TOKEN: 'tok-file',
      GH_TOKEN: 'gh-file',
    });
    expect(notes).toEqual([]);
  });

  it('lets a variable of the environment win over the file', () => {
    const { environment } = environmentWithCredentialsFile(
      { ATLASSIAN_API_TOKEN: 'tok-env' },
      files(file),
    );

    expect(environment.ATLASSIAN_API_TOKEN).toBe('tok-env');
    expect(environment.ATLASSIAN_EMAIL).toBe('ana@example.com');
  });

  it('changes nothing when there is no file', () => {
    expect(environmentWithCredentialsFile({ GH_TOKEN: 'x' }, files(undefined))).toEqual({
      environment: { GH_TOKEN: 'x' },
      notes: [],
    });
  });

  it('is not read when git does not ignore it, and says how to fix that without printing a value', () => {
    const { environment, notes } = environmentWithCredentialsFile({}, files(file, false));

    expect(environment).toEqual({});
    expect(notes).toEqual([
      'The file .agent-factory/credentials was not read: git does not ignore it, so it could be committed with its secrets. Add ".agent-factory/" to .gitignore (and remove the file from git if it is tracked).',
    ]);
  });

  it('names the line of one that is not NAME=value, and not what it holds', () => {
    const { environment, notes } = environmentWithCredentialsFile(
      {},
      files('ATLASSIAN_EMAIL=ana@example.com\nsecret-without-name\n'),
    );

    expect(environment).toEqual({ ATLASSIAN_EMAIL: 'ana@example.com' });
    expect(notes).toEqual([
      'Line 2 of .agent-factory/credentials is not NAME=value, so it was skipped.',
    ]);
  });
});

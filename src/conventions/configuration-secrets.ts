import { itemOf, keyUnder } from './configuration-block.js';
import type { ConfigurationEntry, ConfigurationValue } from './configuration-block.js';
import type { ConfigurationFile, ConfigurationProblem } from './configuration-types.js';

/** What suggests a secret wherever it stands in the letters of a key, as in `clientSecret` or `api-key`. */
const SECRET_IN_LETTERS =
  /password|passwd|passphrase|secret|token|credential|creds|bearer|apikey|privatekey|accesskey|sshkey/;

/** What suggests a secret only as a word of its own. */
const SECRET_WORD = /(?:^|[^a-z0-9])pwd(?:$|[^a-z0-9])/;

/**
 * Whether the name of a key suggests that its value is a password or a token. Errs on the side of
 * yes: a key that only counts tokens, such as `token-limit`, is taken for a secret too.
 */
export function suggestsASecret(key: string): boolean {
  const lowerCase = key.toLowerCase();
  return SECRET_IN_LETTERS.test(lowerCase.replace(/[^a-z0-9]/g, '')) || SECRET_WORD.test(lowerCase);
}

/**
 * The keys of a block whose names suggest a password or a token, wherever they stand, as errors:
 * no secret is part of the Project configuration. What stands under such a key is not looked at,
 * and its value is never repeated.
 */
export function findSecretKeys(
  entries: readonly ConfigurationEntry[],
  file: ConfigurationFile,
  path = '',
): ConfigurationProblem[] {
  return entries.flatMap(({ key, place, value }): ConfigurationProblem[] => {
    const pathOfKey = keyUnder(path, key);
    if (!suggestsASecret(key)) {
      return findSecretKeysIn(value, file, pathOfKey);
    }
    return [
      {
        code: 'configuration-key-secret',
        severity: 'error',
        file,
        key: pathOfKey,
        message: `The key "${pathOfKey}" in ${file} looks like a password or a token. Remove it with its value: the file is committed, and no secret is part of the Project configuration. Each person keeps their credentials on their own machine.`,
        place,
      },
    ];
  });
}

function findSecretKeysIn(
  value: ConfigurationValue,
  file: ConfigurationFile,
  path: string,
): ConfigurationProblem[] {
  switch (value.kind) {
    case 'text':
      return [];
    case 'group':
      return findSecretKeys(value.entries, file, path);
    case 'list':
      return value.items.flatMap((item, index) =>
        findSecretKeysIn(item, file, itemOf(path, index)),
      );
  }
}

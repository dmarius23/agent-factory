import type { ConfigurationEntry, ConfigurationValue } from './configuration-block.js';
import type { ConfigurationFile, ConfigurationProblem } from './configuration-types.js';

const SECRET_WORDS = new Set([
  'password',
  'passwords',
  'passwd',
  'pwd',
  'passphrase',
  'secret',
  'secrets',
  'token',
  'tokens',
  'credential',
  'credentials',
  'apikey',
]);

/** Words that suggest a secret when they stand before `key`, as in `api-key`. */
const WORDS_BEFORE_KEY = new Set(['api', 'private', 'access', 'secret']);

/** Whether the name of a key suggests that its value is a password or a token. */
export function suggestsASecret(key: string): boolean {
  const words = key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/);
  return words.some(
    (word, index) =>
      SECRET_WORDS.has(word) || (word === 'key' && WORDS_BEFORE_KEY.has(words[index - 1] ?? '')),
  );
}

/**
 * The keys of a block whose names suggest a password or a token, wherever they stand, as errors:
 * no secret is part of the Project configuration. What stands under such a key is not looked at.
 */
export function findSecretKeys(
  entries: readonly ConfigurationEntry[],
  file: ConfigurationFile,
  path = '',
): ConfigurationProblem[] {
  return entries.flatMap(({ key, place, value }): ConfigurationProblem[] => {
    const pathOfKey = path === '' ? key : `${path}.${key}`;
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
        findSecretKeysIn(item, file, `${path}[${index + 1}]`),
      );
  }
}

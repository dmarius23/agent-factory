import { itemOf, keyUnder } from './configuration-block.js';
import type { ConfigurationEntry, ConfigurationValue } from './configuration-block.js';
import type { ConfigurationFile, ConfigurationProblem } from './configuration-types.js';
import { suggestsASecret } from './configuration-secrets.js';
import type { Place, ProblemCode } from './types.js';

/** What a text holds, for the messages of problems: `the address of the Jira site`, such as `example.atlassian.net`. */
export interface Holds {
  what: string;
  example: string;
}

/**
 * Reads the keys of one group of the block and reports what is wrong with them. A key that is in
 * error reads as an empty text, so that reading goes on; `whenSound` then gives nothing.
 */
export interface KeyReader {
  /** The text of a key that has to be there. */
  text: (key: string, holds: Holds) => string;
  /** The text of a key that may be left out. */
  optionalText: (key: string, holds: Holds) => string | undefined;
  /** The text of a key that has to be there, as one of a fixed set of words: the kinds of `of`. */
  choice: <Choice extends string>(
    key: string,
    of: string,
    choices: readonly Choice[],
  ) => Choice | undefined;
  /** A whole number from `min` to `max` under a key that may be left out. */
  optionalWholeNumber: (
    key: string,
    holds: { what: string; example: string; min: number; max: number },
  ) => number | undefined;
  /** The texts of a list under a key that may be left out. */
  optionalListOfTexts: (key: string, holds: Holds) => string[] | undefined;
  /** The keys under a key that has to be there. `holds` says what they are, for the messages. */
  group: (key: string, holds: string) => KeyReader | undefined;
  /** The keys under a key that may be left out. `holds` says what they are, for the messages. */
  optionalGroup: (key: string, holds: string) => KeyReader | undefined;
  /**
   * What `readItem` reads from each group of keys that a key lists. The key has to be there and to
   * list at least one. Gives nothing when the list or one of its items is in error.
   */
  listOfGroups: <Item>(
    key: string,
    holds: { list: string; item: string },
    readItem: (item: KeyReader) => Item,
  ) => Item[] | undefined;
  /** Reports the group itself as in error. `whatIsWrong` completes `The key "…" in <file> …`. */
  invalid: (code: ProblemCode, whatIsWrong: string) => void;
  /** What was read from the group, unless a key of the group, or of a group under it, is in error. */
  whenSound: <Read>(read: Read) => Read | undefined;
  /**
   * Reports as warnings the keys of the group, and of the groups read under it, that nothing
   * asked for. To call once everything was read.
   */
  reportUnknownKeys: () => void;
}

/** A group of keys of the block, and where it stands. */
export interface KeyGroup {
  entries: readonly ConfigurationEntry[];
  /** The keys that lead to the group from the top of the block, such as `tracker`. Empty for the block itself. */
  path: string;
  /** Where a key that is missing from the group is reported. */
  place: Place;
}

type ValueKind = ConfigurationValue['kind'];

const A_VALUE_OF_KIND: Record<ValueKind, string> = {
  text: 'a text',
  list: 'a list',
  group: 'a group of keys',
};

/**
 * A reader of the keys of `group`, which stands in the block of `file`. Every problem goes to
 * `report` as it is found.
 */
export function keyReader(
  group: KeyGroup,
  file: ConfigurationFile,
  report: (problem: ConfigurationProblem) => void,
): KeyReader {
  let errors = 0;
  /** The keys that were asked for, in the order they were first asked for. */
  const known = new Set<string>();
  /** Whether a kind could not be read, so that nothing says which keys belong here. */
  let kindUnknown = false;
  const groupsUnder: KeyReader[] = [];
  const pathOf = (key: string): string => keyUnder(group.path, key);
  const error = (code: ProblemCode, path: string, message: string, place: Place): undefined => {
    errors += 1;
    report({ code, severity: 'error', file, key: path, message, place });
    return undefined;
  };
  const under = (entries: readonly ConfigurationEntry[], path: string, place: Place): KeyReader => {
    const reader = keyReader({ entries, path, place }, file, (problem) => {
      errors += problem.severity === 'error' ? 1 : 0;
      report(problem);
    });
    groupsUnder.push(reader);
    return reader;
  };

  /**
   * The value of a key when it is of the kind asked for. Reports a key that is missing though
   * needed, or of another kind. `holds` says what the key holds; `orElse` is what else can be done
   * about a missing key.
   */
  const read = <Kind extends ValueKind>(
    key: string,
    kind: Kind,
    holds: string,
    { needed = true, orElse = '' } = {},
  ): (ConfigurationValue & { kind: Kind }) | undefined => {
    known.add(key);
    const entry = group.entries.find((candidate) => candidate.key === key);
    if (entry !== undefined) {
      return ofKind(entry.value, kind, pathOf(key), entry.place, holds);
    }
    return needed
      ? error(
          'configuration-key-missing',
          pathOf(key),
          `The key "${pathOf(key)}" is missing in ${file}. Add it with ${holds}${orElse}.`,
          group.place,
        )
      : undefined;
  };

  const ofKind = <Kind extends ValueKind>(
    value: ConfigurationValue,
    kind: Kind,
    path: string,
    place: Place,
    holds: string,
  ): (ConfigurationValue & { kind: Kind }) | undefined => {
    const empty =
      (value.kind === 'text' && value.text === '') ||
      (value.kind === 'list' && value.items.length === 0);
    const severalLines = value.kind === 'text' && value.text.includes('\n');
    if (value.kind === kind && !empty && !severalLines) {
      return value as ConfigurationValue & { kind: Kind };
    }
    const whatItIs = empty
      ? 'empty'
      : severalLines
        ? 'a text of several lines'
        : A_VALUE_OF_KIND[value.kind];
    const whatItHasToBe = severalLines ? 'a text of one line' : A_VALUE_OF_KIND[kind];
    return error(
      'configuration-value-wrong-kind',
      path,
      `The key "${path}" in ${file} is ${whatItIs}, and it has to be ${whatItHasToBe}. Write it as ${holds}.`,
      place,
    );
  };

  const textThat = ({ what, example }: Holds): string => `${what}, such as "${example}"`;

  return {
    text: (key, holds) => read(key, 'text', textThat(holds))?.text ?? '',
    optionalText: (key, holds) => read(key, 'text', textThat(holds), { needed: false })?.text,
    optionalWholeNumber: (key, { what, example, min, max }) => {
      const written = read(key, 'text', textThat({ what, example }), { needed: false });
      if (written === undefined) return undefined;
      const number = /^\d+$/.test(written.text) ? Number(written.text) : Number.NaN;
      if (number >= min && number <= max) return number;
      const entry = group.entries.find((candidate) => candidate.key === key);
      return error(
        'configuration-value-wrong-kind',
        pathOf(key),
        `The key "${pathOf(key)}" in ${file} is "${written.text}", and it has to be a whole number of seconds from ${min} to ${max}. Write it as ${what}, such as "${example}".`,
        entry?.place ?? group.place,
      );
    },
    optionalListOfTexts: (key, holds) => {
      const errorsBefore = errors;
      const list = read(key, 'list', `a list of texts, each ${textThat(holds)}`, {
        needed: false,
      });
      const items = (list?.items ?? []).map(
        (item, index) =>
          ofKind(item, 'text', itemOf(pathOf(key), index), item.place, textThat(holds))?.text,
      );
      return list === undefined || errors !== errorsBefore
        ? undefined
        : items.filter((item): item is string => item !== undefined);
    },
    choice: <Choice extends string>(key: string, of: string, choices: readonly Choice[]) => {
      const written = read(key, 'text', `the kind of ${of}: ${listed(choices)}`);
      const chosen = choices.find((choice) => choice === written?.text);
      kindUnknown ||= chosen === undefined;
      if (written !== undefined && chosen === undefined) {
        error(
          'configuration-value-unknown',
          pathOf(key),
          `The key "${pathOf(key)}" in ${file} names "${written.text}", which is not a kind of ${of} that this version reads. Write ${listed(choices)}.`,
          written.place,
        );
      }
      return chosen;
    },
    group: (key, holds) => {
      const value = read(key, 'group', holds, OR_SET_UP);
      return value && under(value.entries, pathOf(key), placeOfKey(group, key));
    },
    optionalGroup: (key, holds) => {
      const value = read(key, 'group', holds, { needed: false });
      return value && under(value.entries, pathOf(key), placeOfKey(group, key));
    },
    listOfGroups: <Item>(
      key: string,
      holds: { list: string; item: string },
      readItem: (item: KeyReader) => Item,
    ) => {
      const errorsBefore = errors;
      const list = read(key, 'list', holds.list, OR_SET_UP);
      const items = (list?.items ?? []).flatMap((item, index) => {
        const path = itemOf(pathOf(key), index);
        const itemGroup = ofKind(item, 'group', path, item.place, holds.item);
        return itemGroup ? [readItem(under(itemGroup.entries, path, item.place))] : [];
      });
      return errors === errorsBefore ? items : undefined;
    },
    invalid: (code, whatIsWrong) => {
      error(code, group.path, `The key "${group.path}" in ${file} ${whatIsWrong}`, group.place);
    },
    whenSound: (whatWasRead) => (errors === 0 ? whatWasRead : undefined),
    reportUnknownKeys: () => {
      for (const { key, place } of kindUnknown ? [] : group.entries) {
        if (!known.has(key) && !suggestsASecret(key)) {
          report({
            code: 'configuration-key-unknown',
            severity: 'warning',
            file,
            key: pathOf(key),
            message: `The key "${pathOf(key)}" in ${file} is not known to this version of the tool and is not read. Check its spelling. The keys read here are: ${[...known].join(', ')}.`,
            place,
          });
        }
      }
      groupsUnder.forEach((reader) => reader.reportUnknownKeys());
    },
  };
}

/** What else can be done about a missing group of keys or list: the setup skill writes them. */
const OR_SET_UP = { orElse: ', or run /setup-agent-factory to write them' };

function placeOfKey(group: KeyGroup, key: string): Place {
  return group.entries.find((entry) => entry.key === key)?.place ?? group.place;
}

/** `a`, `a or b`, `a, b or c`. */
function listed(words: readonly string[]): string {
  return words.length < 2
    ? words.join('')
    : `${words.slice(0, -1).join(', ')} or ${words.at(-1) ?? ''}`;
}

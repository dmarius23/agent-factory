import { isAlias, isMap, isScalar, isSeq, parseDocument } from 'yaml';
import type { ConfigurationFile, ConfigurationProblem } from './configuration-types.js';
import { placeOf } from './text-positions.js';
import type { Place } from './types.js';

/** A value of the block: a text, a list of values, or a group of keys with values of their own. */
export type ConfigurationValue =
  | { kind: 'text'; text: string; place: Place }
  | { kind: 'list'; items: ConfigurationValue[]; place: Place }
  | { kind: 'group'; entries: ConfigurationEntry[]; place: Place };

export interface ConfigurationEntry {
  key: string;
  /** The place of the key. */
  place: Place;
  value: ConfigurationValue;
}

/** The structured block at the very top of a configuration file. */
export interface ConfigurationBlock {
  /** The place of the line of three hyphens that opens the block. */
  place: Place;
  entries: ConfigurationEntry[];
}

/** How a key under a group is named from the top of the block down, such as `tracker.site`. */
export function keyUnder(path: string, key: string): string {
  return path === '' ? key : `${path}.${key}`;
}

/** How an item of a list is named from the top of the block down. Items count from 1, as lines do. */
export function itemOf(path: string, index: number): string {
  return `${path}[${index + 1}]`;
}

const OPENING_LINE = /^\uFEFF?---[ \t]*\r?\n/;
const CLOSING_LINE = /^---[ \t]*\r?$/m;
const END_OF_LINE = /\r?\n/;

const UNREADABLE = { code: 'configuration-block-unreadable', severity: 'error' } as const;

/**
 * Reads the block of YAML between two lines of three hyphens at the very top of a file. The prose
 * below the block is not looked at. Every value is read as text, a list or a group: `12` and
 * `true` are the texts they are written as. Without a readable block, the problem says why.
 */
export function readConfigurationBlock(
  text: string,
  file: ConfigurationFile,
): { block: ConfigurationBlock } | { problem: ConfigurationProblem } {
  const opening = OPENING_LINE.exec(text);
  if (opening === null) {
    return {
      problem: {
        code: 'configuration-block-missing',
        severity: 'error',
        file,
        message: `${file} has no configuration block at its very top. Run /setup-agent-factory to write the block, or open the file with a line of three hyphens, then the keys, then a second line of three hyphens.`,
        place: placeOf(text, 0, text.search(/\r?\n|$/)),
      },
    };
  }
  const openingLine = placeOf(text, opening[0].indexOf('---'), 3);
  const start = opening[0].length;
  const closing = CLOSING_LINE.exec(text.slice(start));
  if (closing === null) {
    return {
      problem: {
        ...UNREADABLE,
        code: 'configuration-block-not-closed',
        file,
        message: `The configuration block of ${file} is opened and never closed. Add a line of three hyphens after its last key.`,
        place: openingLine,
      },
    };
  }
  const yaml = text.slice(start, start + closing.index);
  const placeInFile: PlaceInFile = (from, to) => {
    const endOfLine = END_OF_LINE.exec(yaml.slice(from));
    const end = endOfLine === null ? to : Math.min(to, from + endOfLine.index);
    return placeOf(text, start + from, end - from);
  };
  const document = parseDocument(yaml, { schema: 'failsafe', prettyErrors: false });
  const mistake = document.errors[0];
  if (mistake !== undefined) {
    return {
      problem: {
        ...UNREADABLE,
        file,
        message: `The configuration block of ${file} is not valid YAML: ${mistake.message.replace(/\.$/, '')}. Correct the block at or before this place.`,
        place: placeOfMistake(yaml, mistake.pos, placeInFile),
      },
    };
  }
  const notRead: NotRead[] = [];
  const top = valueOf(document.contents, placeInFile, notRead);
  const firstNotRead = notRead[0];
  if (firstNotRead !== undefined) {
    return {
      problem: {
        ...UNREADABLE,
        file,
        message: `The configuration block of ${file} ${firstNotRead.why}`,
        place: firstNotRead.place,
      },
    };
  }
  if (top.kind !== 'group' && document.contents !== null) {
    return {
      problem: {
        ...UNREADABLE,
        file,
        message: `The configuration block of ${file} holds no keys. Write it as keys with their values, each key on a line of its own, followed by a colon.`,
        place: top.place,
      },
    };
  }
  return { block: { place: openingLine, entries: top.kind === 'group' ? top.entries : [] } };
}

/** The place of what stands from one position of the YAML to another, cut at the end of its first line. */
type PlaceInFile = (from: number, to: number) => Place;

/**
 * Where a mistake in the YAML is shown. What is never closed is noticed only where the block
 * ends: it is shown on the last line of the block, not on the line that closes the block.
 */
function placeOfMistake(
  yaml: string,
  [from, to]: [number, number],
  placeInFile: PlaceInFile,
): Place {
  const written = yaml.trimEnd();
  if (from < written.length) {
    return placeInFile(from, to);
  }
  return placeInFile(written.lastIndexOf('\n') + 1, written.length);
}

/** Something that is valid YAML and that the block does not read. `why` completes "The configuration block of <file> …". */
interface NotRead {
  why: string;
  place: Place;
}

/** What plain texts stand for no value in YAML. */
const NO_VALUE = new Set(['~', 'null', 'Null', 'NULL']);

function valueOf(node: unknown, placeInFile: PlaceInFile, notRead: NotRead[]): ConfigurationValue {
  const place = placeOfNode(node, placeInFile);
  if (isMap(node)) {
    const entries = node.items.flatMap(({ key, value }): ConfigurationEntry[] => {
      if (!isScalar(key)) {
        notRead.push({
          why: 'has a key that is not a plain word. Write every key as lower-case words joined by hyphens, followed by a colon.',
          place: placeOfNode(key, placeInFile),
        });
        return [];
      }
      return [
        {
          key: String(key.value),
          place: placeOfNode(key, placeInFile),
          value: valueOf(value, placeInFile, notRead),
        },
      ];
    });
    return { kind: 'group', entries, place };
  }
  if (isSeq(node)) {
    const items = node.items.map((item) => valueOf(item, placeInFile, notRead));
    return { kind: 'list', items, place };
  }
  if (isAlias(node)) {
    notRead.push({
      why: `uses the alias "*${node.source}", which is not read here. Write the value out where it is used.`,
      place,
    });
  }
  if (!isScalar(node) || (node.type === 'PLAIN' && NO_VALUE.has(String(node.value)))) {
    return { kind: 'text', text: '', place };
  }
  return { kind: 'text', text: String(node.value ?? '').trim(), place };
}

function placeOfNode(node: unknown, placeInFile: PlaceInFile): Place {
  const range = (node as { range?: [number, number, number] | null } | null)?.range;
  return range ? placeInFile(range[0], range[1]) : placeInFile(0, 0);
}

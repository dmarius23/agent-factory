import { isAlias, isMap, isScalar, isSeq, parseDocument } from 'yaml';
import type { Document } from 'yaml';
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

const OPENING_LINE = /^---[ \t]*\r?\n/;
const CLOSING_LINE = /^---[ \t]*\r?$/m;

/**
 * Reads the block of YAML between two lines of three hyphens at the very top of a file. The prose
 * below the block is not looked at. Every value is read as text, a list or a group: `12` and
 * `true` are the texts they are written as. Without a readable block, the problem says why.
 */
export function readConfigurationBlock(
  text: string,
  file: ConfigurationFile,
): ConfigurationBlock | ConfigurationProblem {
  const opening = OPENING_LINE.exec(text);
  if (opening === null) {
    return {
      code: 'configuration-block-missing',
      severity: 'error',
      file,
      message: `${file} has no configuration block at its very top. Run /setup-agent-factory to write the block, or open the file with a line of three hyphens, then the keys, then a second line of three hyphens.`,
      place: placeOf(text, 0, firstLineOf(text).length),
    };
  }
  const start = opening[0].length;
  const closing = CLOSING_LINE.exec(text.slice(start));
  if (closing === null) {
    return {
      ...UNREADABLE,
      code: 'configuration-block-not-closed',
      file,
      message: `The configuration block of ${file} is opened and never closed. Add a line of three hyphens after its last key.`,
      place: placeOf(text, 0, 3),
    };
  }
  const yaml = text.slice(start, start + closing.index);
  const placeInFile: PlaceInFile = (from, to) => {
    const endOfLine = yaml.indexOf('\n', from);
    const end = endOfLine === -1 ? to : Math.min(to, endOfLine);
    return placeOf(text, start + from, end - from);
  };
  const document = parseDocument(yaml, { schema: 'failsafe', prettyErrors: false });
  const mistake = document.errors[0];
  if (mistake !== undefined) {
    return {
      ...UNREADABLE,
      file,
      message: `The configuration block of ${file} is not valid YAML: ${mistake.message.replace(/\.$/, '')}. Correct the block at this place.`,
      place: placeInFile(...mistake.pos),
    };
  }
  const top = valueOf(document.contents, document, placeInFile);
  if (top.kind !== 'group' && document.contents !== null) {
    return {
      ...UNREADABLE,
      file,
      message: `The configuration block of ${file} holds no keys. Write it as keys with their values, each key on a line of its own, followed by a colon.`,
      place: top.place,
    };
  }
  return { place: placeOf(text, 0, 3), entries: top.kind === 'group' ? top.entries : [] };
}

const UNREADABLE = { code: 'configuration-block-unreadable', severity: 'error' } as const;

function firstLineOf(text: string): string {
  return /^[^\r\n]*/.exec(text)?.[0] ?? '';
}

/** The place of what stands from one position of the YAML to another, cut at the end of its first line. */
type PlaceInFile = (from: number, to: number) => Place;

function valueOf(node: unknown, document: Document, placeInFile: PlaceInFile): ConfigurationValue {
  const resolved = isAlias(node) ? node.resolve(document) : node;
  if (isMap(resolved)) {
    const entries = resolved.items.flatMap(({ key, value }): ConfigurationEntry[] =>
      isScalar(key) && key.range
        ? [
            {
              key: String(key.value),
              place: placeInFile(key.range[0], key.range[1]),
              value: valueOf(value, document, placeInFile),
            },
          ]
        : [],
    );
    return { kind: 'group', entries, place: placeOfNode(resolved, placeInFile) };
  }
  if (isSeq(resolved)) {
    const items = resolved.items.map((item) => valueOf(item, document, placeInFile));
    return { kind: 'list', items, place: placeOfNode(resolved, placeInFile) };
  }
  const text = isScalar(resolved) ? String(resolved.value ?? '') : '';
  return { kind: 'text', text, place: placeOfNode(resolved, placeInFile) };
}

function placeOfNode(node: unknown, placeInFile: PlaceInFile): Place {
  const range = (node as { range?: [number, number, number] | null } | null)?.range;
  return range ? placeInFile(range[0], range[1]) : placeInFile(0, 0);
}

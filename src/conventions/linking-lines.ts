import { NUMBER, SHORT_NAME } from './id-forms.js';
import { placeOf } from './text-positions.js';
import type { ArtifactText, Place, Problem, ProblemCode } from './types.js';

/** The keys of the lines that link artifacts. */
export type LineKey = 'Traces to' | 'Depends on';

/** How the targets of a line are written, for the messages of problems. */
const TARGETS_FORM: Record<LineKey, string> = {
  'Traces to': '<target>, <target>',
  'Depends on': '<short name>@<stage>, <short name>@<stage>',
};

/** A line as it is found in the text: its key and, apart, each target between the commas. */
export interface FoundLine {
  key: LineKey;
  /** The targets as they are written, each without the space around it. An empty one is left out. */
  targets: WrittenTarget[];
  place: Place;
}

export interface WrittenTarget {
  written: string;
  place: Place;
}

/** What may stand before the key: the line is indented, or it is a list item. */
const BEFORE_THE_KEY = /^[ \t]*(?:(?:[-*+]|\d+[.)])[ \t]+)?/;

/**
 * Finds the lines with the given keys. A line stands at the start of a line of text, written as
 * the key, a colon, a space and the targets, with commas between them. It is looked for in the
 * readable text, so a line inside code is not found, and its targets are taken as they are written.
 */
export function findLines(
  { written: text, readable }: ArtifactText,
  keys: readonly LineKey[],
): { lines: FoundLine[]; problems: Problem[] } {
  const lines: FoundLine[] = [];
  const problems: Problem[] = [];
  let lineStart = 0;
  for (const readableLine of readable.split('\n')) {
    const keyStart = lineStart + (BEFORE_THE_KEY.exec(readableLine)?.[0].length ?? 0);
    const lineEnd = lineStart + readableLine.trimEnd().length;
    const fromKey = readable.slice(keyStart, lineEnd);
    const key = keys.find((candidate) => new RegExp(`^${candidate}:(?:[ \\t]|$)`).test(fromKey));
    if (key !== undefined) {
      const targetsStart = keyStart + key.length + 1;
      const { targets, missing } = splitTargets(text, targetsStart, lineEnd);
      lines.push({ key, targets, place: placeOf(text, keyStart, lineEnd - keyStart) });
      problems.push(...missing.map((place) => targetMissing(key, place)));
    } else {
      const nearMiss = findNearMiss(fromKey, keys);
      if (nearMiss !== undefined) {
        problems.push(nearMissProblem(nearMiss, placeOf(text, keyStart, nearMiss.written.length)));
      }
    }
    lineStart += readableLine.length + 1;
  }
  return { lines, problems };
}

/** Splits what follows the colon at its commas. A target with nothing in it is reported as missing. */
function splitTargets(
  text: string,
  start: number,
  end: number,
): { targets: WrittenTarget[]; missing: Place[] } {
  const targets: WrittenTarget[] = [];
  const missing: Place[] = [];
  let slotStart = start;
  for (const slot of text.slice(start, end).split(',')) {
    const written = slot.trim();
    if (written === '') {
      missing.push(placeOf(text, slotStart, 0));
    } else {
      const offset = slotStart + slot.indexOf(written);
      targets.push({ written, place: placeOf(text, offset, written.length) });
    }
    slotStart += slot.length + 1;
  }
  return { targets, missing };
}

function targetMissing(key: LineKey, place: Place): Problem {
  return {
    code: 'line-target-missing',
    severity: 'error',
    message: `A target is missing on this "${key}:" line. Write the line as "${key}: ${TARGETS_FORM[key]}", or remove it.`,
    place,
  };
}

/** Text that looks like a line with one of the keys but is not written as one. */
interface NearMiss {
  key: LineKey;
  code: NearMissCode;
  /** The part that gives it away, from the start of the key. */
  written: string;
}

type NearMissCode = Extract<
  ProblemCode,
  'line-key-capitals' | 'line-key-misspelled' | 'line-colon-missing' | 'line-space-missing'
>;

const WHAT_IS_WRONG: Record<NearMissCode, string> = {
  'line-key-capitals': 'but the capitals of its key differ',
  'line-key-misspelled': 'but its key is spelled differently',
  'line-colon-missing': 'but the colon after the key is missing',
  'line-space-missing': 'but the space after the colon is missing',
};

/** How many letters may differ before a word before a colon no longer counts as a misspelled key. */
const MISSPELLING_LIMIT = 2;

/** Words, spaces and hyphens up to the first colon: what may be meant as a key. */
const BEFORE_THE_COLON = /^([A-Za-z][A-Za-z -]*):/;

/** Something that, without its colon, can still only be a target of the line with that key. */
const LOOKS_LIKE_A_TARGET: Record<LineKey, RegExp> = {
  'Traces to': new RegExp(`^(?:${SHORT_NAME}/S${NUMBER}|REQ-${NUMBER}|legacy:.+)$`),
  'Depends on': new RegExp(`^${SHORT_NAME}@\\S+$`),
};

function findNearMiss(fromKey: string, keys: readonly LineKey[]): NearMiss | undefined {
  for (const key of keys) {
    if (fromKey.startsWith(`${key}:`)) {
      return { key, code: 'line-space-missing', written: `${key}:` };
    }
    const beforeTheColon = BEFORE_THE_COLON.exec(fromKey)?.[1];
    if (beforeTheColon !== undefined) {
      const lettersThatDiffer = editDistance(beforeTheColon.toLowerCase(), key.toLowerCase());
      if (lettersThatDiffer === 0) {
        return { key, code: 'line-key-capitals', written: beforeTheColon };
      }
      if (lettersThatDiffer <= MISSPELLING_LIMIT) {
        return { key, code: 'line-key-misspelled', written: beforeTheColon };
      }
    }
    const afterTheKey = fromKey.slice(key.length);
    const startsWithTheKey =
      fromKey.slice(0, key.length).toLowerCase() === key.toLowerCase() && /^[ \t]/.test(afterTheKey);
    const namesATarget = afterTheKey
      .split(',')
      .some((target) => LOOKS_LIKE_A_TARGET[key].test(target.trim()));
    if (startsWithTheKey && namesATarget) {
      return { key, code: 'line-colon-missing', written: fromKey.slice(0, key.length) };
    }
  }
  return undefined;
}

function nearMissProblem({ key, code, written }: NearMiss, place: Place): Problem {
  return {
    code,
    severity: 'warning',
    message: `"${written}" looks like the line "${key}:", ${WHAT_IS_WRONG[code]}. Write the line as "${key}: ${TARGETS_FORM[key]}".`,
    place,
  };
}

/** The number of letters to add, remove or replace to turn one text into the other. */
function editDistance(one: string, other: string): number {
  let distances = Array.from({ length: other.length + 1 }, (_, index) => index);
  for (let i = 1; i <= one.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= other.length; j += 1) {
      const replace = (distances[j - 1] ?? 0) + (one[i - 1] === other[j - 1] ? 0 : 1);
      next.push(Math.min(replace, (distances[j] ?? 0) + 1, (next[j - 1] ?? 0) + 1));
    }
    distances = next;
  }
  return distances[other.length] ?? 0;
}

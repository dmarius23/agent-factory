import { LIST_MARKER, placeOf } from './text-positions.js';
import type { ArtifactText, Place, Problem, ProblemCode } from './types.js';

/** A kind of line that links artifacts, as the reader of that line describes it. */
export interface LinkingLineForm {
  /** The key as it has to be written, such as `Traces to`. */
  key: string;
  /** How the targets are written, for the messages of problems. */
  targetsForm: string;
  /** Whether the text can only be meant as a target of this line. It tells a near miss from ordinary text. */
  looksLikeATarget: (written: string) => boolean;
}

/** A linking line as it is found in the text, with each target between its commas. */
export interface LinkingLine {
  /** The targets as they are written, each without the space around it. An empty one is left out. */
  targets: WrittenTarget[];
  place: Place;
}

export interface WrittenTarget {
  written: string;
  place: Place;
}

/** What may stand before the key: the line of text is indented, or it is a list item. */
const BEFORE_THE_KEY = new RegExp(`^[ \\t]*(?:${LIST_MARKER})?`);

/**
 * Finds the linking lines of one form. A linking line stands at the start of a line of text,
 * written as the key, a colon, a space and the targets, with commas between them. It is looked for
 * in the readable text, so a line inside code is not found, and its targets are taken as they are
 * written. Text that looks like the line but is not written as one is reported.
 */
export function findLinkingLines(
  { written: text, readable }: ArtifactText,
  form: LinkingLineForm,
): { lines: LinkingLine[]; problems: Problem[] } {
  const exactly = new RegExp(`^${form.key}:(?:[ \\t\\u00a0]|$)`);
  const lines: LinkingLine[] = [];
  const problems: Problem[] = [];
  let lineStart = 0;
  for (const lineOfText of readable.split('\n')) {
    const keyStart = lineStart + (BEFORE_THE_KEY.exec(lineOfText)?.[0].length ?? 0);
    const lineEnd = lineStart + lineOfText.trimEnd().length;
    const fromKey = readable.slice(keyStart, lineEnd);
    if (exactly.test(fromKey)) {
      const { targets, missing } = splitTargets(text, keyStart + form.key.length + 1, lineEnd);
      lines.push({ targets, place: placeOf(text, keyStart, lineEnd - keyStart) });
      problems.push(...missing.map((place) => targetMissing(form, place)));
    } else {
      const nearMiss = findNearMiss(fromKey, form);
      if (nearMiss !== undefined) {
        problems.push({
          code: nearMiss.code,
          severity: 'warning',
          message: `"${nearMiss.written}" looks like the line "${form.key}:", ${WHAT_IS_WRONG[nearMiss.code]}. Write the line as "${form.key}: ${form.targetsForm}".`,
          place: placeOf(text, keyStart, nearMiss.written.length),
        });
      }
    }
    lineStart += lineOfText.length + 1;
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

function targetMissing({ key, targetsForm }: LinkingLineForm, place: Place): Problem {
  return {
    code: 'line-target-missing',
    severity: 'error',
    message: `A target is missing on this "${key}:" line. Write the line as "${key}: ${targetsForm}", or remove it.`,
    place,
  };
}

type NearMissCode = Extract<
  ProblemCode,
  | 'line-key-capitals'
  | 'line-key-misspelled'
  | 'line-key-emphasis'
  | 'line-colon-missing'
  | 'line-space-missing'
  | 'line-space-before-colon'
>;

const WHAT_IS_WRONG: Record<NearMissCode, string> = {
  'line-key-capitals': 'but the capitals of its key differ',
  'line-key-misspelled': 'but its key is spelled differently',
  'line-key-emphasis': 'but its key is in bold or italics',
  'line-colon-missing': 'but the colon after the key is missing',
  'line-space-missing': 'but the space after the colon is missing',
  'line-space-before-colon': 'but a space stands before the colon',
};

/** Text that looks like a linking line but is not written as one. */
interface NearMiss {
  code: NearMissCode;
  /** The part that gives it away, from where the key starts. */
  written: string;
}

/** Words up to the first colon: what may be meant as a key. */
const BEFORE_THE_COLON = /^([A-Za-z][A-Za-z _-]*):(.*)$/;

/**
 * Judges text that does not open with the key written exactly. A misspelled key and a missing
 * colon count only when a target follows, so that ordinary text with similar words is left alone.
 */
function findNearMiss(fromKey: string, form: LinkingLineForm): NearMiss | undefined {
  const { key } = form;
  const namesATarget = (targets: string): boolean =>
    targets.split(',').some((target) => form.looksLikeATarget(target.trim()));

  const emphasised = new RegExp(`^[*_]{1,3}${key}[*_]{0,3}:[*_]{0,3}`).exec(fromKey)?.[0];
  if (emphasised !== undefined) {
    return { code: 'line-key-emphasis', written: emphasised };
  }
  if (fromKey.startsWith(`${key}:`)) {
    return { code: 'line-space-missing', written: `${key}:` };
  }
  const [, beforeTheColon, afterTheColon = ''] = BEFORE_THE_COLON.exec(fromKey) ?? [];
  if (beforeTheColon !== undefined) {
    if (beforeTheColon !== key && beforeTheColon.trimEnd() === key) {
      return { code: 'line-space-before-colon', written: `${beforeTheColon}:` };
    }
    const lettersThatDiffer = editDistance(beforeTheColon.toLowerCase(), key.toLowerCase());
    if (lettersThatDiffer === 0) {
      return { code: 'line-key-capitals', written: beforeTheColon };
    }
    if (lettersThatDiffer === 1 && namesATarget(afterTheColon)) {
      return { code: 'line-key-misspelled', written: beforeTheColon };
    }
    return undefined;
  }
  const opensWithTheKey = new RegExp(`^${key}[ \\t]`, 'i').test(fromKey);
  if (opensWithTheKey && namesATarget(fromKey.slice(key.length))) {
    return { code: 'line-colon-missing', written: fromKey.slice(0, key.length) };
  }
  return undefined;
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

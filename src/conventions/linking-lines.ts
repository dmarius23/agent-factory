import { ARTIFACT_KINDS } from './artifact-kinds.js';
import { LIST_MARKER, placeOf } from './text-positions.js';
import type {
  ArtifactFindings,
  ArtifactKind,
  ArtifactText,
  LineSyntax,
  Place,
  Problem,
  ProblemCode,
} from './types.js';

/**
 * A kind of linking line: a line of text that is written as a key, a colon, a space and the
 * targets. `Traces to:` and `Depends on:` are two, and other Features register more.
 */
export interface LineForm extends LineSyntax {
  /**
   * Whether the text can only be meant as a target of this line. It tells a near miss from
   * ordinary text. Without it, any text can be a target.
   */
  looksLikeATarget?: (written: string) => boolean;
  /** Whether the line is a problem when it stands in a document it is not read in. */
  reportedWhereNotRead: boolean;
  /** Turns the lines found on one artifact into what the parser returns for them. */
  read: (lines: readonly LinkingLine[], text: ArtifactText, kind: ArtifactKind) => ArtifactFindings;
}

/** A linking line as it is found in the text, with each of its targets. */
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
 * Reads the linking lines of an artifact. A linking line stands at the start of a line of text. It
 * is looked for in the readable text, so a line inside code is not found, and its targets are taken
 * as they are written. Text that looks like a line of this kind of artifact but is not written as
 * one is reported.
 */
export function readLinkingLines(
  text: ArtifactText,
  kind: ArtifactKind,
  forms: readonly LineForm[],
): ArtifactFindings {
  const { written, readable } = text;
  const formsReadHere = forms.filter((form) => form.artifacts.includes(kind));
  const found = new Map<LineForm, LinkingLine[]>();
  const problems: Problem[] = [];
  let lineStart = 0;
  for (const lineOfText of readable.split('\n')) {
    const keyStart = lineStart + (BEFORE_THE_KEY.exec(lineOfText)?.[0].length ?? 0);
    const lineEnd = lineStart + lineOfText.trimEnd().length;
    const fromKey = readable.slice(keyStart, lineEnd);
    const form = forms.find((candidate) => opensWithTheKey(fromKey, candidate));
    if (form === undefined) {
      const nearMiss = nearMissProblem(fromKey, formsReadHere, written, keyStart);
      problems.push(...(nearMiss === undefined ? [] : [nearMiss]));
    } else if (formsReadHere.includes(form)) {
      const targetsStart = keyStart + form.key.length + 1;
      const { targets, missing } = splitTargets(written, targetsStart, lineEnd, form.separator);
      const line = { targets, place: placeOf(written, keyStart, lineEnd - keyStart) };
      found.set(form, [...(found.get(form) ?? []), line]);
      problems.push(...missing.map((place) => targetMissing(form, place)));
    } else if (form.reportedWhereNotRead && ARTIFACT_KINDS[kind].markdown) {
      problems.push(notReadHere(form, kind, placeOf(written, keyStart, lineEnd - keyStart)));
    }
    lineStart += lineOfText.length + 1;
  }
  const read = [...found].map(([form, lines]) => form.read(lines, text, kind));
  return {
    lines: read.flatMap((findings) => findings.lines ?? []),
    problems: [...problems, ...read.flatMap((findings) => findings.problems ?? [])],
  };
}

/** Whether the text opens with the key of the form, written exactly, its colon and a space or nothing. */
function opensWithTheKey(fromKey: string, { key }: LineForm): boolean {
  return new RegExp(`^${key}:(?:[ \\t\\u00a0]|$)`).test(fromKey);
}

function notReadHere({ key, artifacts }: LineForm, kind: ArtifactKind, place: Place): Problem {
  const whereItIsRead = artifacts.map((artifact) => ARTIFACT_KINDS[artifact].where);
  const last = whereItIsRead.pop() ?? '';
  const everywhere = whereItIsRead.length === 0 ? last : `${whereItIsRead.join(', ')} or ${last}`;
  return {
    code: 'line-on-wrong-artifact',
    severity: 'error',
    message: `The line "${key}:" is not read ${ARTIFACT_KINDS[kind].where}. Write it ${everywhere}, or remove it here.`,
    place,
  };
}

/** The first near miss of one of the forms, as a problem at the place where the key would start. */
function nearMissProblem(
  fromKey: string,
  forms: readonly LineForm[],
  text: string,
  keyStart: number,
): Problem | undefined {
  for (const form of forms) {
    const nearMiss = findNearMiss(fromKey, form);
    if (nearMiss !== undefined) {
      return {
        code: nearMiss.code,
        severity: 'warning',
        message: `"${nearMiss.written}" looks like the line "${form.key}:", ${WHAT_IS_WRONG[nearMiss.code]}. Write the line as "${form.key}: ${form.valueForm}".`,
        place: placeOf(text, keyStart, nearMiss.written.length),
      };
    }
  }
  return undefined;
}

/**
 * Splits what follows the colon at the separator of the form. A target with nothing in it is
 * reported as missing.
 */
function splitTargets(
  text: string,
  start: number,
  end: number,
  separator: LineSyntax['separator'],
): { targets: WrittenTarget[]; missing: Place[] } {
  const targets: WrittenTarget[] = [];
  const missing: Place[] = [];
  let slotStart = start;
  for (const slot of splitAt(separator, text.slice(start, end))) {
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

function splitAt(separator: LineSyntax['separator'], value: string): string[] {
  return separator === 'none' ? [value] : value.split(separator);
}

function targetMissing({ key, valueForm }: LineForm, place: Place): Problem {
  return {
    code: 'line-target-missing',
    severity: 'error',
    message: `A target is missing on this "${key}:" line. Write the line as "${key}: ${valueForm}", or remove it.`,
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
 * Judges text that does not open with the key written exactly. A misspelled key counts only when a
 * target follows its colon. A key without its colon counts only when what follows can only be a
 * target, so never for a line whose targets are any text: ordinary sentences open with such words.
 */
function findNearMiss(fromKey: string, form: LineForm): NearMiss | undefined {
  const { key, looksLikeATarget } = form;
  const targetsIn = (value: string): string[] =>
    splitAt(form.separator, value).map((target) => target.trim());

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
    const namesATarget = targetsIn(afterTheColon).some(
      (target) => target !== '' && (looksLikeATarget?.(target) ?? true),
    );
    if (lettersThatDiffer === 1 && namesATarget) {
      return { code: 'line-key-misspelled', written: beforeTheColon };
    }
    return undefined;
  }
  const keyWithoutColon = new RegExp(`^${key}[ \\t]`, 'i').test(fromKey);
  const canOnlyBeTargets =
    looksLikeATarget !== undefined && targetsIn(fromKey.slice(key.length)).some(looksLikeATarget);
  if (keyWithoutColon && canOnlyBeTargets) {
    return { code: 'line-colon-missing', written: fromKey.slice(0, key.length) };
  }
  return undefined;
}

/** The number of letters to add, remove or replace to turn one text into the other. */
export function editDistance(one: string, other: string): number {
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

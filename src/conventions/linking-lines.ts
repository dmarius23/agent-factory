import { LIST_MARKER, placeOf } from './text-positions.js';
import type {
  ArtifactFindings,
  ArtifactKind,
  ArtifactText,
  Place,
  Problem,
  ProblemCode,
} from './types.js';

/**
 * A kind of linking line: a line of text that is written as a key, a colon, a space and the
 * targets. `Traces to:` and `Depends on:` are two, and other features register more.
 */
export interface LineForm {
  /** The key as it has to be written, such as `Traces to`. */
  key: string;
  /** The kinds of artifact the line is read on. */
  artifacts: readonly ArtifactKind[];
  /** How the value is written, for the messages of problems. */
  valueForm: string;
  /** What stands between two targets. With `none`, the whole value is one target. */
  separator: TargetSeparator;
  /** Whether the text can only be meant as a target of this line. It tells a near miss from ordinary text. */
  looksLikeATarget: (written: string) => boolean;
  /** Whether the line is a problem when it stands on a kind of artifact it is not read on. */
  problemElsewhere: boolean;
  /** Turns the lines found on one artifact into what the parser returns for them. */
  read: (lines: readonly LinkingLine[], text: ArtifactText, kind: ArtifactKind) => ArtifactFindings;
}

export type TargetSeparator = ',' | ';' | 'none';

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
  const formsHere = forms.filter((form) => form.artifacts.includes(kind));
  const found = new Map<LineForm, LinkingLine[]>();
  const problems: Problem[] = [];
  let lineStart = 0;
  for (const lineOfText of readable.split('\n')) {
    const keyStart = lineStart + (BEFORE_THE_KEY.exec(lineOfText)?.[0].length ?? 0);
    const lineEnd = lineStart + lineOfText.trimEnd().length;
    const fromKey = readable.slice(keyStart, lineEnd);
    const form = formsHere.find((candidate) => opensWithTheKey(fromKey, candidate));
    if (form !== undefined) {
      const targetsStart = keyStart + form.key.length + 1;
      const { targets, missing } = splitTargets(written, targetsStart, lineEnd, form.separator);
      const line = { targets, place: placeOf(written, keyStart, lineEnd - keyStart) };
      found.set(form, [...(found.get(form) ?? []), line]);
      problems.push(...missing.map((place) => targetMissing(form, place)));
    } else {
      const formElsewhere = forms.find((candidate) => opensWithTheKey(fromKey, candidate));
      if (formElsewhere === undefined) {
        problems.push(...nearMissProblems(fromKey, formsHere, placeOf(written, keyStart, 0)));
      } else if (formElsewhere.problemElsewhere) {
        const place = placeOf(written, keyStart, lineEnd - keyStart);
        problems.push(onWrongArtifact(formElsewhere, kind, place));
      }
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

/** Where a line stands when it stands on an artifact of each kind, as the messages say it. */
const WHERE: Record<ArtifactKind, string> = {
  'feature-record': 'on a Feature record',
  spec: 'in a Spec',
  ticket: 'on a Ticket',
  question: 'on a Question',
  'requirements-list': 'in the requirements list',
  'commit-message': 'in a commit message',
  'branch-name': 'in a branch name',
  'pull-request-title': 'in a pull request title',
};

function onWrongArtifact({ key, artifacts }: LineForm, kind: ArtifactKind, place: Place): Problem {
  const whereItBelongs = artifacts.map((artifact) => WHERE[artifact]);
  const last = whereItBelongs.pop() ?? 'nowhere';
  const allPlaces = whereItBelongs.length === 0 ? last : `${whereItBelongs.join(', ')} or ${last}`;
  return {
    code: 'line-on-wrong-artifact',
    severity: 'error',
    message: `The line "${key}:" is not read ${WHERE[kind]}. Write it ${allPlaces}, or remove it here.`,
    place,
  };
}

/** The first near miss of one of the forms, as a problem at the place where the key would start. */
function nearMissProblems(fromKey: string, forms: readonly LineForm[], start: Place): Problem[] {
  for (const form of forms) {
    const nearMiss = findNearMiss(fromKey, form);
    if (nearMiss !== undefined) {
      return [
        {
          code: nearMiss.code,
          severity: 'warning',
          message: `"${nearMiss.written}" looks like the line "${form.key}:", ${WHAT_IS_WRONG[nearMiss.code]}. Write the line as "${form.key}: ${form.valueForm}".`,
          place: { ...start, length: nearMiss.written.length },
        },
      ];
    }
  }
  return [];
}

/**
 * Splits what follows the colon at the separator of the form. A target with nothing in it is
 * reported as missing.
 */
function splitTargets(
  text: string,
  start: number,
  end: number,
  separator: TargetSeparator,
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

function splitAt(separator: TargetSeparator, value: string): string[] {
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
 * Judges text that does not open with the key written exactly. A misspelled key and a missing
 * colon count only when a target follows, so that ordinary text with similar words is left alone.
 */
function findNearMiss(fromKey: string, form: LineForm): NearMiss | undefined {
  const { key } = form;
  const namesATarget = (targets: string): boolean =>
    splitAt(form.separator, targets).some((target) => form.looksLikeATarget(target.trim()));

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
  const keyWithoutColon = new RegExp(`^${key}[ \\t]`, 'i').test(fromKey);
  if (keyWithoutColon && namesATarget(fromKey.slice(key.length))) {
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

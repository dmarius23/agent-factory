import { readNumberedId } from './id-forms.js';
import { findLinkingLines } from './linking-lines.js';
import type { LinkingLine, LinkingLineForm } from './linking-lines.js';
import type {
  ArtifactFindings,
  ArtifactText,
  Problem,
  TraceTarget,
  TracesToLine,
} from './types.js';
import { findUserStories } from './user-stories.js';

/** A target before it is known where it stands. */
type Unplaced<Target> = Target extends unknown ? Omit<Target, 'place'> : never;

/** Which targets a `Traces to:` line may name where it stands, and what to say about any other. */
interface TargetRule {
  read: (written: string) => Unplaced<TraceTarget> | undefined;
  whatIsWrong: string;
}

const ON_A_TICKET: TargetRule = {
  read: readUserStoryReference,
  whatIsWrong:
    'is not a User story cited from outside its Spec. On a Ticket, "Traces to:" names User stories such as "payments/S3".',
};

const UNDER_A_USER_STORY: TargetRule = {
  read: (written) => readRequirement(written) ?? readLegacyEntryPoint(written),
  whatIsWrong:
    'is not a Requirement or a legacy entry point. Under a User story, "Traces to:" names Requirements such as "REQ-12" and legacy entry points such as "legacy:GET /invoices".',
};

const TRACES_TO: LinkingLineForm = {
  key: 'Traces to',
  targetsForm: '<target>, <target>',
  looksLikeATarget: (written) =>
    [ON_A_TICKET, UNDER_A_USER_STORY].some((rule) => rule.read(written) !== undefined),
};

/** Reads the `Traces to:` lines of a Ticket: the User stories the Ticket traces to. */
export function readTracesToOfTicket(text: ArtifactText): ArtifactFindings {
  const found = findLinkingLines(text, TRACES_TO);
  const read = found.lines.map((line) => readTracesTo(line, ON_A_TICKET));
  return {
    lines: read.map(({ line }) => line),
    problems: [...found.problems, ...read.flatMap(({ problems }) => problems)],
  };
}

const HEADING = /^[ \t]*#{1,6}[ \t]/;

/**
 * Reads the `Traces to:` lines of a Spec: the Requirements and legacy entry points that the User
 * story above each line traces to. A heading ends the User story above it.
 */
export function readTracesToOfSpec(text: ArtifactText): ArtifactFindings {
  const found = findLinkingLines(text, TRACES_TO);
  const userStories = findUserStories(text);
  const linesOfText = text.readable.split('\n');
  const lines: TracesToLine[] = [];
  const problems: Problem[] = [...found.problems];
  for (const line of found.lines) {
    const userStory = userStories
      .filter((candidate) => candidate.place.line < line.place.line)
      .at(-1);
    const headingBetween =
      userStory !== undefined &&
      linesOfText
        .slice(userStory.place.line, line.place.line - 1)
        .some((between) => HEADING.test(between));
    if (userStory === undefined || headingBetween) {
      problems.push({
        code: 'traces-to-without-user-story',
        severity: 'error',
        message:
          'This "Traces to:" line stands under no User story. Write it directly under the User story it belongs to.',
        place: line.place,
      });
      continue;
    }
    const read = readTracesTo(line, UNDER_A_USER_STORY);
    lines.push({ ...read.line, userStory: userStory.number });
    problems.push(...read.problems);
  }
  return { lines, problems };
}

function readTracesTo(
  { targets: writtenTargets, place }: LinkingLine,
  rule: TargetRule,
): { line: TracesToLine; problems: Problem[] } {
  const targets: TraceTarget[] = [];
  const problems: Problem[] = [];
  for (const target of writtenTargets) {
    const read = rule.read(target.written);
    if (read === undefined) {
      problems.push({
        code: 'traces-to-target-invalid',
        severity: 'error',
        message: `"${target.written}" ${rule.whatIsWrong}`,
        place: target.place,
      });
    } else {
      targets.push({ ...read, place: target.place });
    }
  }
  return { line: { kind: 'traces-to', targets, place }, problems };
}

function readUserStoryReference(written: string): Unplaced<TraceTarget> | undefined {
  const { feature, number } = readNumberedId('user-story', written) ?? {};
  return feature === undefined || number === undefined
    ? undefined
    : { kind: 'user-story-reference', id: `${feature}/S${number}`, feature, number };
}

function readRequirement(written: string): Unplaced<TraceTarget> | undefined {
  const number = readNumberedId('requirement', written)?.number;
  return number === undefined ? undefined : { kind: 'requirement', id: `REQ-${number}`, number };
}

const LEGACY = 'legacy:';

/** The name of a legacy entry point is whatever follows `legacy:` up to the next comma. */
function readLegacyEntryPoint(written: string): Unplaced<TraceTarget> | undefined {
  const name = written.startsWith(LEGACY) ? written.slice(LEGACY.length).trim() : '';
  return name === '' ? undefined : { kind: 'legacy-entry-point', id: `${LEGACY}${name}`, name };
}

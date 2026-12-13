import { readNumberedId } from './id-forms.js';
import { findLines } from './linking-lines.js';
import type { FoundLine, WrittenTarget } from './linking-lines.js';
import type { ArtifactFindings, ArtifactText, Problem, TraceTarget } from './types.js';
import { findUserStories } from './user-stories.js';

/** Reads one written target, or returns nothing when it is not a target that may stand there. */
type TargetReader = (target: WrittenTarget) => TraceTarget | undefined;

/** Reads the `Traces to:` lines of a Ticket: the User stories the Ticket implements. */
export function readTracesToOfTicket(text: ArtifactText): ArtifactFindings {
  const found = findLines(text, ['Traces to']);
  const read = found.lines.map((line) =>
    readTargets(
      line,
      readUserStoryTarget,
      'is not a User story cited from outside its Spec. On a Ticket, "Traces to:" names User stories such as "payments/S3".',
    ),
  );
  return {
    lines: found.lines.map(({ place }, index) => ({
      kind: 'traces-to',
      targets: read[index]?.targets ?? [],
      place,
    })),
    problems: [...found.problems, ...read.flatMap(({ problems }) => problems)],
  };
}

const HEADING = /^[ \t]*#{1,6}[ \t]/;

/**
 * Reads the `Traces to:` lines of a Spec: the Requirements and legacy entry points that the User
 * story above each line traces to. A heading ends the User story above it.
 */
export function readTracesToOfSpec(text: ArtifactText): ArtifactFindings {
  const found = findLines(text, ['Traces to']);
  const userStories = findUserStories(text);
  const readableLines = text.readable.split('\n');
  const lines: NonNullable<ArtifactFindings['lines']> = [];
  const problems: Problem[] = [...found.problems];
  for (const line of found.lines) {
    const userStory = userStories
      .filter((candidate) => candidate.place.line < line.place.line)
      .at(-1);
    const headingBetween =
      userStory !== undefined &&
      readableLines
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
    const read = readTargets(
      line,
      (target) => readRequirementTarget(target) ?? readLegacyEntryPointTarget(target),
      'is not a Requirement or a legacy entry point. Under a User story, "Traces to:" names Requirements such as "REQ-12" and legacy entry points such as "legacy:GET /invoices".',
    );
    lines.push({
      kind: 'traces-to',
      userStory: userStory.number,
      targets: read.targets,
      place: line.place,
    });
    problems.push(...read.problems);
  }
  return { lines, problems };
}

function readTargets(
  line: FoundLine,
  readTarget: TargetReader,
  whatIsWrong: string,
): { targets: TraceTarget[]; problems: Problem[] } {
  const targets: TraceTarget[] = [];
  const problems: Problem[] = [];
  for (const written of line.targets) {
    const target = readTarget(written);
    if (target === undefined) {
      problems.push({
        code: 'traces-to-target-invalid',
        severity: 'error',
        message: `"${written.written}" ${whatIsWrong}`,
        place: written.place,
      });
    } else {
      targets.push(target);
    }
  }
  return { targets, problems };
}

function readUserStoryTarget({ written, place }: WrittenTarget): TraceTarget | undefined {
  const { feature, number } = readNumberedId('user-story', written) ?? {};
  return feature === undefined || number === undefined
    ? undefined
    : { kind: 'user-story', id: `${feature}/S${number}`, feature, number, place };
}

function readRequirementTarget({ written, place }: WrittenTarget): TraceTarget | undefined {
  const number = readNumberedId('requirement', written)?.number;
  return number === undefined
    ? undefined
    : { kind: 'requirement', id: `REQ-${number}`, number, place };
}

const LEGACY = 'legacy:';

/** The name of a legacy entry point is whatever follows `legacy:` up to the next comma. */
function readLegacyEntryPointTarget({ written, place }: WrittenTarget): TraceTarget | undefined {
  const name = written.startsWith(LEGACY) ? written.slice(LEGACY.length).trim() : '';
  return name === ''
    ? undefined
    : { kind: 'legacy-entry-point', id: `${LEGACY}${name}`, name, place };
}

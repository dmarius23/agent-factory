import { QUESTION_LINE_KEYS, userStoryId } from '../conventions/index.js';
import type { ParsedArtifact } from '../conventions/index.js';
import type { ExtractionProblem } from './snapshot.js';

/** A Question of the Tracker, as far as the checks need it. */
export interface KnownQuestion {
  id: string;
  open: boolean;
}

/**
 * Checks the `Evidence:`, `Open:` and `Decided by:` lines of one Spec. They are plain checks on
 * what the Spec says: the legacy code is not opened, and whether the evidence is right is for the
 * reviewer. `userStories` are the User stories of the Spec that were not removed, by number.
 */
export function extractionProblems(input: {
  feature: string;
  link: string;
  parsed: ParsedArtifact;
  extracted: boolean;
  userStories: ReadonlySet<number>;
  questions: ReadonlyMap<string, KnownQuestion>;
}): ExtractionProblem[] {
  const { feature, link, parsed, extracted, userStories, questions } = input;
  const problems: ExtractionProblem[] = [];
  const report = (
    code: ExtractionProblem['code'],
    severity: ExtractionProblem['severity'],
    userStory: number,
    message: string,
  ): void => {
    problems.push({ code, severity, artifact: userStoryId(feature, userStory), message, link });
  };

  if (extracted) {
    const withEvidence = new Set<number>();
    for (const line of parsed.lines) {
      if (line.kind === 'evidence' && line.pieces.length > 0) {
        withEvidence.add(line.userStory);
      }
      if (
        line.kind === 'traces-to' &&
        line.userStory !== undefined &&
        line.targets.some((target) => target.kind === 'requirement')
      ) {
        withEvidence.add(line.userStory);
      }
    }
    for (const number of [...userStories].sort((a, b) => a - b)) {
      if (withEvidence.has(number)) continue;
      const id = userStoryId(feature, number);
      report(
        'extracted-user-story-without-evidence',
        'warning',
        number,
        `${id} is in an extracted Spec and has neither an "Evidence:" line nor a "Traces to:" line that names a Requirement. Add "Evidence: <file or section>" under the User story, naming where it came from, or trace it to the Requirement it adds.`,
      );
    }
  }

  for (const line of parsed.lines) {
    if (line.kind !== 'open' && line.kind !== 'decided-by') continue;
    if (!userStories.has(line.userStory)) continue;
    const key = QUESTION_LINE_KEYS[line.kind];
    const id = userStoryId(feature, line.userStory);
    for (const target of line.targets) {
      const question = questions.get(target.id);
      if (target.feature !== feature) {
        report(
          'user-story-names-question-of-another-feature',
          'error',
          line.userStory,
          `${id} names ${target.id} in its "${key}:" line, a Question of another Feature. Name a Question of ${feature}, or move the User story to the Spec of ${target.feature}.`,
        );
      } else if (question === undefined) {
        report(
          'user-story-names-unknown-question',
          'error',
          line.userStory,
          `${id} names ${target.id} in its "${key}:" line, and the Tracker has no such Question. Correct the Question ID, or raise the Question in the Tracker.`,
        );
      } else if (line.kind === 'open' && !question.open) {
        report(
          'user-story-open-on-answered-question',
          'warning',
          line.userStory,
          `${id} is still open on ${target.id}, which is answered. Update the User story to the answer and replace its "Open:" line with "Decided by: ${target.id}".`,
        );
      }
    }
  }
  return problems;
}

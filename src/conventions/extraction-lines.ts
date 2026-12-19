import { questionId, readNumberedId } from './id-forms.js';
import type { LineForm, LinkingLine } from './linking-lines.js';
import type {
  ArtifactFindings,
  ArtifactText,
  EvidenceLine,
  Problem,
  QuestionLine,
  QuestionReference,
} from './types.js';
import { userStoryAboveIn } from './user-stories.js';

/**
 * The lines that stand under a User story of an extracted Spec: `Evidence:`, `Open:` and
 * `Decided by:`. Each is read in a Spec only, and a line that stands under no User story is a problem.
 */

/** `Evidence:` names the files or sections of documents the User story came from, separated by semicolons. */
export const EVIDENCE: LineForm = {
  key: 'Evidence',
  artifacts: ['spec'],
  valueForm: '<file or section>; <file or section>',
  separator: ';',
  reportedWhereNotRead: false,
  read: (lines, text) =>
    readLinesUnderUserStories('Evidence', lines, text, ({ targets, place }, userStory) => ({
      line: {
        kind: 'evidence',
        userStory,
        pieces: targets.map(({ written, place: where }) => ({ value: written, place: where })),
        place,
      },
      problems: [],
    })),
};

/** The key of each kind of line that names a Question, as it is written. */
export const QUESTION_LINE_KEYS = {
  open: 'Open',
  'decided-by': 'Decided by',
} as const satisfies Record<QuestionLine['kind'], string>;

/** `Open:` names the Question that the User story waits for. */
export const OPEN: LineForm = questionForm('open');

/** `Decided by:` names the answered Question that settled the User story. */
export const DECIDED_BY: LineForm = questionForm('decided-by');

function questionForm(kind: QuestionLine['kind']): LineForm {
  return {
    key: QUESTION_LINE_KEYS[kind],
    artifacts: ['spec'],
    valueForm: '<Question ID>',
    separator: ',',
    reportedWhereNotRead: false,
    looksLikeATarget: (written) => readQuestion(written) !== undefined,
    read: (lines, text) =>
      readLinesUnderUserStories(QUESTION_LINE_KEYS[kind], lines, text, (line, userStory) => {
        const targets: QuestionReference[] = [];
        const problems: Problem[] = [];
        for (const target of line.targets) {
          const question = readQuestion(target.written);
          if (question === undefined) {
            problems.push({
              code: 'question-line-target-invalid',
              severity: 'error',
              message: `"${target.written}" is not a Question ID. Under a User story, "${QUESTION_LINE_KEYS[kind]}:" names a Question such as "billing.Q3".`,
              place: target.place,
            });
          } else {
            targets.push({ ...question, place: target.place });
          }
        }
        return { line: { kind, userStory, targets, place: line.place }, problems };
      }),
  };
}

/**
 * Reads the lines of one key of a Spec: each belongs to the User story above it, and one that
 * stands under none is a problem. `readLine` turns a line under a User story into what it says.
 */
function readLinesUnderUserStories<Line extends EvidenceLine | QuestionLine>(
  key: string,
  found: readonly LinkingLine[],
  text: ArtifactText,
  readLine: (line: LinkingLine, userStory: number) => { line: Line; problems: Problem[] },
): ArtifactFindings {
  const userStoryAbove = userStoryAboveIn(text);
  const lines: Line[] = [];
  const problems: Problem[] = [];
  for (const line of found) {
    const userStory = userStoryAbove(line.place);
    if (userStory === undefined) {
      problems.push(withoutUserStory(key, line.place));
      continue;
    }
    const read = readLine(line, userStory.number);
    lines.push(read.line);
    problems.push(...read.problems);
  }
  return { lines, problems };
}

function readQuestion(written: string): Omit<QuestionReference, 'place'> | undefined {
  const { feature, number } = readNumberedId('question', written) ?? {};
  return feature === undefined || number === undefined
    ? undefined
    : { id: questionId(feature, number), feature, number };
}

function withoutUserStory(key: string, place: Problem['place']): Problem {
  return {
    code: 'user-story-line-without-user-story',
    severity: 'error',
    message: `This "${key}:" line stands under no User story. Write it directly under the User story it belongs to.`,
    place,
  };
}

import { readNumberedId } from './id-forms.js';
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
  read: (lines, text) => readEvidence(lines, text),
};

/** `Open:` names the Question that the User story waits for. */
export const OPEN: LineForm = questionForm('Open', 'open');

/** `Decided by:` names the answered Question that settled the User story. */
export const DECIDED_BY: LineForm = questionForm('Decided by', 'decided-by');

function questionForm(key: string, kind: QuestionLine['kind']): LineForm {
  return {
    key,
    artifacts: ['spec'],
    valueForm: '<Question ID>',
    separator: ',',
    reportedWhereNotRead: false,
    looksLikeATarget: (written) => readQuestion(written) !== undefined,
    read: (lines, text) => readQuestionLines(kind, key, lines, text),
  };
}

function readEvidence(found: readonly LinkingLine[], text: ArtifactText): ArtifactFindings {
  const userStoryAbove = userStoryAboveIn(text);
  const lines: EvidenceLine[] = [];
  const problems: Problem[] = [];
  for (const { targets, place } of found) {
    const userStory = userStoryAbove(place);
    if (userStory === undefined) {
      problems.push(withoutUserStory('Evidence', place));
      continue;
    }
    lines.push({
      kind: 'evidence',
      userStory: userStory.number,
      pieces: targets.map(({ written, place: where }) => ({ value: written, place: where })),
      place,
    });
  }
  return { lines, problems };
}

function readQuestionLines(
  kind: QuestionLine['kind'],
  key: string,
  found: readonly LinkingLine[],
  text: ArtifactText,
): ArtifactFindings {
  const userStoryAbove = userStoryAboveIn(text);
  const lines: QuestionLine[] = [];
  const problems: Problem[] = [];
  for (const { targets: written, place } of found) {
    const userStory = userStoryAbove(place);
    if (userStory === undefined) {
      problems.push(withoutUserStory(key, place));
      continue;
    }
    const targets: QuestionReference[] = [];
    for (const target of written) {
      const question = readQuestion(target.written);
      if (question === undefined) {
        problems.push({
          code: 'question-line-target-invalid',
          severity: 'error',
          message: `"${target.written}" is not a Question ID. Under a User story, "${key}:" names a Question such as "billing.Q3".`,
          place: target.place,
        });
      } else {
        targets.push({ ...question, place: target.place });
      }
    }
    lines.push({ kind, userStory: userStory.number, targets, place });
  }
  return { lines, problems };
}

function readQuestion(written: string): Omit<QuestionReference, 'place'> | undefined {
  const { feature, number } = readNumberedId('question', written) ?? {};
  return feature === undefined || number === undefined
    ? undefined
    : { id: `${feature}.Q${number}`, feature, number };
}

function withoutUserStory(key: string, place: Problem['place']): Problem {
  return {
    code: 'user-story-line-without-user-story',
    severity: 'error',
    message: `This "${key}:" line stands under no User story. Write it directly under the User story it belongs to.`,
    place,
  };
}

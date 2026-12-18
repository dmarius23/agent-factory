import { editDistance } from './linking-lines.js';
import type { LineForm, LinkingLine } from './linking-lines.js';
import type {
  ArtifactFindings,
  ArtifactKind,
  ArtifactText,
  LineDefinition,
  Problem,
  RegisteredLine,
  RegisteredTarget,
} from './types.js';
import { userStoryAboveIn } from './user-stories.js';

/** One or more words of letters, with one space between them. */
const KEY = /^[A-Za-z]+(?: [A-Za-z]+)*$/;

/**
 * Turns the description of a line that another Feature registers into a line the parser reads.
 * Throws when the line cannot be registered next to the lines with the existing keys.
 */
export function validatedLineForm(
  definition: LineDefinition,
  existingKeys: readonly string[],
): LineForm {
  const { key, artifacts, check } = definition;
  const refuse = (why: string): never => {
    throw new Error(`Cannot register the line "${key}:": ${why}`);
  };
  if (!KEY.test(key)) {
    refuse(
      'a key is one or more words of letters with one space between them, such as "Decided by".',
    );
  }
  if (artifacts.length === 0) {
    refuse('it names no kind of artifact to stand on.');
  }
  for (const existing of existingKeys) {
    const lettersThatDiffer = editDistance(existing.toLowerCase(), key.toLowerCase());
    if (lettersThatDiffer === 0) {
      refuse(`the line "${existing}:" already exists.`);
    }
    if (lettersThatDiffer === 1) {
      refuse(
        `it is one letter away from the line "${existing}:", so a misspelled key could not be told from it.`,
      );
    }
  }
  return {
    ...definition,
    reportedWhereNotRead: true,
    ...(check === undefined
      ? {}
      : { looksLikeATarget: (written: string) => check(written) === undefined }),
    read: (lines, text, kind) => readRegisteredLines(definition, lines, text, kind),
  };
}

function readRegisteredLines(
  { key, check }: LineDefinition,
  found: readonly LinkingLine[],
  text: ArtifactText,
  kind: ArtifactKind,
): ArtifactFindings {
  const userStoryAbove = kind === 'spec' ? userStoryAboveIn(text) : () => undefined;
  const lines: RegisteredLine[] = [];
  const problems: Problem[] = [];
  for (const line of found) {
    const targets: RegisteredTarget[] = [];
    for (const { written, place } of line.targets) {
      const whatIsWrong = check?.(written);
      if (whatIsWrong === undefined) {
        targets.push({ value: written, place });
      } else {
        problems.push({
          code: 'line-target-invalid',
          severity: 'error',
          message: `"${written}" ${whatIsWrong}`,
          place,
        });
      }
    }
    const userStory = userStoryAbove(line.place)?.number;
    lines.push({
      kind: 'registered',
      key,
      ...(userStory === undefined ? {} : { userStory }),
      targets,
      place: line.place,
    });
  }
  return { lines, problems };
}

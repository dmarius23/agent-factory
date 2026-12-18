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
 * Turns the description of a line that another feature registers into a line the parser reads.
 * Throws when the key is not written as a key, or when it is among the existing keys, whatever
 * its capitals.
 */
export function lineFormOf(definition: LineDefinition, existingKeys: readonly string[]): LineForm {
  const { key, artifacts, valueForm, separator, check } = definition;
  if (!KEY.test(key)) {
    throw new Error(
      `Cannot register the line "${key}:": a key is one or more words of letters with one space between them, such as "Decided by".`,
    );
  }
  const existing = existingKeys.find((other) => other.toLowerCase() === key.toLowerCase());
  if (existing !== undefined) {
    throw new Error(
      `Cannot register the line "${key}:": the line "${existing}:" already exists.`,
    );
  }
  return {
    key,
    artifacts,
    valueForm,
    separator,
    problemElsewhere: true,
    looksLikeATarget: (written) => written !== '' && check(written) === undefined,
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
      const whatIsWrong = check(written);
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

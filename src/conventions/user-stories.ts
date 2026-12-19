import { isShortName, NUMBER, SHORT_NAME, userStoryId } from './id-forms.js';
import { LIST_MARKER, placeOf } from './text-positions.js';
import type {
  ArtifactFindings,
  ArtifactText,
  Place,
  UserStory,
  UserStoryReference,
} from './types.js';

const EMPHASIS = '(?:\\*\\*|__|\\*|_)';

/**
 * A list item or a paragraph that starts with `S<n>:`, where the number, with or without its
 * colon, may be in bold or in italics. The text of the User story is the rest of the line.
 */
const USER_STORY_LINE = new RegExp(
  `^([^\\S\\n]*(?:${LIST_MARKER})?${EMPHASIS}?)(S(${NUMBER}))(${EMPHASIS}?:${EMPHASIS}?)(?:[^\\S\\n].*)?$`,
  'gm',
);

const REMOVED = '(removed)';

/**
 * Reads the User stories of a Spec. They are found in the readable text, and their own text is
 * taken from the Spec as it is written, so that code in it stays part of it.
 */
export function readUserStories(text: ArtifactText): ArtifactFindings {
  return { ids: findUserStories(text) };
}

/** Finds the User stories of a Spec, in the order they are written. */
export function findUserStories({ written: text, readable }: ArtifactText): UserStory[] {
  const userStories: UserStory[] = [];
  for (const match of readable.matchAll(USER_STORY_LINE)) {
    const [line, before, id, digits, upToText] = match as unknown as [
      string,
      string,
      string,
      string,
      string,
    ];
    const number = Number(digits);
    if (number === 0) {
      continue;
    }
    const start = match.index + before.length;
    const userStoryText = text
      .slice(start + id.length + upToText.length, match.index + line.length)
      .trim();
    userStories.push({
      kind: 'user-story',
      id: `S${number}`,
      number,
      text: userStoryText,
      removed: userStoryText === REMOVED,
      place: placeOf(text, start, id.length),
    });
  }
  return userStories;
}

const HEADING = /^[ \t]*#{1,6}[ \t]/;

/**
 * Prepares the answer to "which User story does this place stand under?" for one Spec: the nearest
 * User story above the place. A heading ends the User story above it.
 */
export function userStoryAboveIn(text: ArtifactText): (place: Place) => UserStory | undefined {
  const userStories = findUserStories(text);
  const linesOfText = text.readable.split('\n');
  return ({ line }) => {
    const userStory = userStories.filter((candidate) => candidate.place.line < line).at(-1);
    const headingBetween =
      userStory !== undefined &&
      linesOfText.slice(userStory.place.line, line - 1).some((between) => HEADING.test(between));
    return headingBetween ? undefined : userStory;
  };
}

/**
 * A User story cited from outside its Spec, such as `payments/S3`. It has to stand on its own: not
 * as a part of a path, of a file name or of a longer word.
 */
const USER_STORY_REFERENCE = new RegExp(
  `(?<![\\p{L}\\p{N}./_-])(${SHORT_NAME})/S(${NUMBER})(?![\\p{L}\\p{N}/_-])(?!\\.[\\p{L}\\p{N}])`,
  'gu',
);

/** Reads the User stories that the text cites from outside their Spec. */
export function readUserStoryReferences({ readable }: ArtifactText): ArtifactFindings {
  const ids: UserStoryReference[] = [];
  for (const match of readable.matchAll(USER_STORY_REFERENCE)) {
    const [reference, feature, digits] = match as unknown as [string, string, string];
    const number = Number(digits);
    if (number === 0 || !isShortName(feature)) {
      continue;
    }
    ids.push({
      kind: 'user-story-reference',
      id: userStoryId(feature, number),
      feature,
      number,
      place: placeOf(readable, match.index, reference.length),
    });
  }
  return { ids, problems: [] };
}

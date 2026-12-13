import { isShortName } from './id-forms.js';
import { placeOf } from './text.js';
import type { ArtifactFindings, UserStoryId, UserStoryReference } from './types.js';

/**
 * A list item or a paragraph that starts with `S<n>:`. The text of the User story is the rest of
 * the line.
 */
const USER_STORY_LINE =
  /^([^\S\n]*(?:(?:[-*+]|\d+[.)])[^\S\n]+)?)(S(\d{1,15})):(?:[^\S\n].*)?$/gm;

const REMOVED = '(removed)';

/**
 * Reads the User stories of a Spec. They are found in `readable`, the Spec with its code blanked
 * out, and their text is taken from `text`, the Spec as it is written.
 */
export function readUserStories(readable: string, text: string): ArtifactFindings {
  const ids: UserStoryId[] = [];
  for (const match of readable.matchAll(USER_STORY_LINE)) {
    const [line, before, written, digits] = match as unknown as [string, string, string, string];
    const number = Number(digits);
    if (number === 0) {
      continue;
    }
    const afterColon = match.index + before.length + written.length + 1;
    const storyText = text.slice(afterColon, match.index + line.length).trim();
    ids.push({
      kind: 'user-story',
      id: `S${number}`,
      number,
      text: storyText,
      removed: storyText === REMOVED,
      place: placeOf(text, match.index + before.length, written.length),
    });
  }
  return { ids, problems: [] };
}

/**
 * A User story cited from outside its Spec, such as `payments/S3`. It has to stand on its own: not
 * as a part of a path, of a file name or of a longer word.
 */
const USER_STORY_REFERENCE =
  /(?<![\p{L}\p{N}./_-])([a-z][a-z0-9-]*)\/S(\d{1,15})(?![\p{L}\p{N}/_-])(?!\.[\p{L}\p{N}])/gu;

/** Reads the User stories that the text cites from outside their Spec. */
export function readUserStoryReferences(text: string): ArtifactFindings {
  const ids: UserStoryReference[] = [];
  for (const match of text.matchAll(USER_STORY_REFERENCE)) {
    const [written, feature, digits] = match as unknown as [string, string, string];
    const number = Number(digits);
    if (number === 0 || !isShortName(feature)) {
      continue;
    }
    ids.push({
      kind: 'user-story-reference',
      id: `${feature}/S${number}`,
      feature,
      number,
      place: placeOf(text, match.index, written.length),
    });
  }
  return { ids, problems: [] };
}

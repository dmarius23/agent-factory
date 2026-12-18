import { isShortName, MAX_SHORT_NAME_LENGTH } from './id-forms.js';
import { firstLineOf, placeOf } from './text-positions.js';
import type { ArtifactFindings, ArtifactText } from './types.js';

/** The key of the line that opens a Feature record. */
export const FEATURE_KEY = 'Feature';

const FEATURE_LINE = new RegExp(`^${FEATURE_KEY}:[^\\S\\n]+(\\S.*)$`);

/**
 * Reads the short name of a Feature from the `Feature:` line that opens its record. The line is
 * read as it is written: a short name inside code is not a short name.
 */
export function readFeatureRecord({ written: text }: ArtifactText): ArtifactFindings {
  const { content, offset } = firstLineOf(text);
  const shortName = FEATURE_LINE.exec(content)?.[1];
  if (shortName === undefined) {
    return {
      ids: [],
      problems: [
        {
          code: 'feature-line-missing',
          severity: 'error',
          message:
            'A Feature record opens with the line "Feature: <short name>", for example "Feature: payments". Write it as the first line.',
          place: placeOf(text, offset, content.length),
        },
      ],
    };
  }

  const place = placeOf(text, offset + content.length - shortName.length, shortName.length);
  if (!isShortName(shortName)) {
    return {
      ids: [],
      problems: [
        {
          code: 'feature-short-name-invalid',
          severity: 'error',
          message: `"${shortName}" is not a valid short name for a Feature. Use lower-case letters, digits and hyphens, start with a letter, and use at most ${MAX_SHORT_NAME_LENGTH} characters.`,
          place,
        },
      ],
    };
  }
  return { ids: [{ kind: 'feature', id: shortName, place }], problems: [] };
}

/** The short name of the Feature whose record this is, when its `Feature:` line gives a valid one. */
export function findShortName(text: ArtifactText): string | undefined {
  return readFeatureRecord(text).ids?.find((id) => id.kind === 'feature')?.id;
}

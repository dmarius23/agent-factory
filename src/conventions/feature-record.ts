import { isShortName, MAX_SHORT_NAME_LENGTH } from './id-forms.js';
import { firstLineOf, placeOf } from './text.js';
import type { ArtifactFindings } from './types.js';

const FEATURE_LINE = /^Feature: (\S.*)$/;

/** Reads the short name of a Feature from the `Feature:` line that opens its record. */
export function readFeatureRecord(text: string): ArtifactFindings {
  const { content, offset } = firstLineOf(text);
  const match = FEATURE_LINE.exec(content);
  if (match === null) {
    return {
      ids: [],
      problems: [
        {
          code: 'feature-line-missing',
          severity: 'error',
          message:
            'A Feature record opens with the line "Feature: <short name>", for example "Feature: payments". Add it as the first line.',
          place: { line: 1, column: 1, length: 0 },
        },
      ],
    };
  }

  const written = match[1] as string;
  const place = placeOf(text, offset + content.length - written.length, written.length);
  if (!isShortName(written)) {
    return {
      ids: [],
      problems: [
        {
          code: 'feature-short-name-invalid',
          severity: 'error',
          message: `"${written}" is not a valid short name for a Feature. Use lower-case letters, digits and hyphens, start with a letter, and use at most ${MAX_SHORT_NAME_LENGTH} characters.`,
          place,
        },
      ],
    };
  }
  return { ids: [{ kind: 'feature', id: written, place }], problems: [] };
}

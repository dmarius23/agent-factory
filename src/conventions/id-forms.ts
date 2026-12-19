import type { NumberedKind } from './types.js';

export const MAX_SHORT_NAME_LENGTH = 40;

/** The form of the short name of a Feature, to build patterns from. Its length is checked by `isShortName`. */
export const SHORT_NAME = '[a-z][a-z0-9-]*';

/**
 * The form of the number in an ID, to build patterns from. Leading zeros are allowed when reading.
 * It is capped at 15 digits so that it is always exact as a JavaScript number.
 */
export const NUMBER = '\\d{1,15}';

const WHOLE_SHORT_NAME = new RegExp(`^${SHORT_NAME}$`);

/** Whether the text is a valid short name of a Feature. */
export function isShortName(text: string): boolean {
  return text.length <= MAX_SHORT_NAME_LENGTH && WHOLE_SHORT_NAME.test(text);
}

/** Each numbered ID in its written form: the short name of the Feature where it has one, then the number. */
const NUMBERED_ID: Record<NumberedKind, RegExp> = {
  ticket: new RegExp(`^(${SHORT_NAME})\\.T(${NUMBER})$`),
  question: new RegExp(`^(${SHORT_NAME})\\.Q(${NUMBER})$`),
  'user-story': new RegExp(`^(?:(${SHORT_NAME})/)?S(${NUMBER})$`),
  requirement: new RegExp(`^()REQ-(${NUMBER})$`),
};

/** The written form of the ID of a User story cited from outside its Spec: `payments/S3`. */
export function userStoryId(feature: string, number: number): string {
  return `${feature}/S${number}`;
}

/** The written form of the ID of a Question: `payments.Q3`. */
export function questionId(feature: string, number: number): string {
  return `${feature}.Q${number}`;
}

/** What a numbered ID says: the Feature it names, where it names one, and its number. */
export interface NumberedId {
  feature: string | undefined;
  number: number;
}

/**
 * Reads `text` as the ID of an artifact of the given kind. Returns nothing when the text is not
 * such an ID in its valid form.
 */
export function readNumberedId(kind: NumberedKind, text: string): NumberedId | undefined {
  const match = NUMBERED_ID[kind].exec(text);
  if (match === null) {
    return undefined;
  }
  const feature = match[1] === '' ? undefined : match[1];
  const number = Number(match[2]);
  const validFeature = feature === undefined || isShortName(feature);
  return validFeature && number >= 1 ? { feature, number } : undefined;
}

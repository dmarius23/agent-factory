export const MAX_SHORT_NAME_LENGTH = 40;

const SHORT_NAME = /^[a-z][a-z0-9-]*$/;

/** Whether the text is a valid short name of a Feature. */
export function isShortName(text: string): boolean {
  return text.length <= MAX_SHORT_NAME_LENGTH && SHORT_NAME.test(text);
}

/** The ID a Ticket or a Question carries: the short name of its Feature, a letter and a number. */
export interface OwnId {
  feature: string;
  number: number;
}

/**
 * Reads `text` as the ID of a Ticket (`letter` T) or of a Question (`letter` Q). Returns nothing
 * when the text is not such an ID in its valid form.
 */
export function readOwnId(text: string, letter: 'T' | 'Q'): OwnId | undefined {
  const match = /^([^.]+)\.([A-Z])(\d{1,15})$/.exec(text);
  if (match === null) {
    return undefined;
  }
  const [, feature, writtenLetter, digits] = match as unknown as [string, string, string, string];
  const number = Number(digits);
  return isShortName(feature) && writtenLetter === letter && number >= 1
    ? { feature, number }
    : undefined;
}

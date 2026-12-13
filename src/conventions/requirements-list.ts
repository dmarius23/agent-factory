import { placeOf } from './text.js';
import type { ArtifactFindings, RequirementId } from './types.js';

/**
 * A Requirement ID that opens a list item, a table row, a heading or a paragraph, in bold or not.
 * A Requirement that is only cited further along a line is not declared there.
 */
const REQUIREMENT_DECLARATION =
  /^([^\S\n]*(?:(?:[-*+]|\d+[.)]|#{1,6})[^\S\n]+|\|[^\S\n]*)?(?:\*\*|__)?)(REQ-(\d{1,15}))(?![\p{L}\p{N}-])/gmu;

/** Reads the Requirements that a requirements list declares. */
export function readRequirements(text: string): ArtifactFindings {
  const ids: RequirementId[] = [];
  for (const match of text.matchAll(REQUIREMENT_DECLARATION)) {
    const [, before, written, digits] = match as unknown as [string, string, string, string];
    const number = Number(digits);
    if (number === 0) {
      continue;
    }
    ids.push({
      kind: 'requirement',
      id: `REQ-${number}`,
      number,
      place: placeOf(text, match.index + before.length, written.length),
    });
  }
  return { ids, problems: [] };
}

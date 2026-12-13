import { NUMBER } from './id-forms.js';
import { LIST_MARKER, placeOf } from './text-positions.js';
import type { ArtifactFindings, ArtifactText, RequirementId } from './types.js';

/**
 * A Requirement ID that opens a list item, a table row, a heading or a paragraph. It may be in
 * bold, in italics, struck through (as a withdrawn Requirement may be) or a link. A Requirement
 * that is only cited further along a line is not declared there.
 */
const REQUIREMENT_DECLARATION = new RegExp(
  `^([^\\S\\n]*(?:${LIST_MARKER}|#{1,6}[^\\S\\n]+|\\|[^\\S\\n]*)?[*_~\\[]*)(REQ-(${NUMBER}))(?![\\p{L}\\p{N}-])`,
  'gmu',
);

/** Reads the Requirements that a requirements list declares. */
export function readRequirements({ readable }: ArtifactText): ArtifactFindings {
  const ids: RequirementId[] = [];
  for (const match of readable.matchAll(REQUIREMENT_DECLARATION)) {
    const [, before, id, digits] = match as unknown as [string, string, string, string];
    const number = Number(digits);
    if (number === 0) {
      continue;
    }
    ids.push({
      kind: 'requirement',
      id: `REQ-${number}`,
      number,
      place: placeOf(readable, match.index + before.length, id.length),
    });
  }
  return { ids, problems: [] };
}

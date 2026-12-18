import type { RuleProblem } from './snapshot.js';

/** An artifact that carries an ID of its own, which links from other artifacts end at. */
export interface IdentifiedArtifact {
  /** What the artifact is, in the words of the glossary. */
  kind: 'Feature' | 'Ticket' | 'Question' | 'User story' | 'Requirement';
  /** The ID as other artifacts cite it, such as `payments`, `payments.T3`, `payments/S3` or `REQ-12`. */
  id: string;
  /** The link of the artifact, or of the document it is written in. */
  link: string;
  /** For an artifact that is written in a document with others: the line it stands on, counted from 1. */
  line?: number;
}

/**
 * The same ID on more than one artifact of a kind. Its artifact is the ID, and its link is the
 * link of the first artifact that carries it. The message names every one of them.
 */
export type SameIdProblem = RuleProblem<'id-on-two-artifacts'>;

/** One problem for each ID that more than one artifact of a kind carries, in the order the IDs are first met. */
export function sameIdProblems(artifacts: readonly IdentifiedArtifact[]): SameIdProblem[] {
  const byId = new Map<string, IdentifiedArtifact[]>();
  for (const artifact of artifacts) {
    const key = `${artifact.kind} ${artifact.id}`;
    byId.set(key, [...(byId.get(key) ?? []), artifact]);
  }
  return [...byId.values()].flatMap((sharing): SameIdProblem[] => {
    const [first] = sharing;
    if (first === undefined || sharing.length < 2) return [];
    const { kind, id, link } = first;
    return [
      {
        code: 'id-on-two-artifacts',
        severity: 'error',
        artifact: id,
        message: `More than one ${kind} has the ID ${id}: ${listOf(sharing.map(placeOf))}. Keep the ID on one of them and give every other one an ID of its own, so that a link to ${id} has one end.`,
        link,
      },
    ];
  });
}

/** Where an artifact is found: its link, with its line when it shares a document with others. */
function placeOf({ link, line }: IdentifiedArtifact): string {
  return line === undefined ? link : `line ${line} of ${link}`;
}

/** `a and b`, or `a, b and c`. */
function listOf(places: readonly string[]): string {
  return `${places.slice(0, -1).join(', ')} and ${places.at(-1)}`;
}

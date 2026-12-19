import type { ArtifactKind } from './types.js';

/** What the parser has to know about each kind of artifact, whatever it reads there. */
interface ArtifactKindFacts {
  /**
   * Whether the artifact is a document that people write in markdown by the conventions. There,
   * text inside code is never read, and a registered line that is not read there is a problem.
   */
  markdown: boolean;
  /** Where a line stands when it stands on an artifact of this kind, as the messages say it. */
  where: string;
}

export const ARTIFACT_KINDS: Record<ArtifactKind, ArtifactKindFacts> = {
  'feature-record': { markdown: true, where: 'on a Feature record' },
  spec: { markdown: true, where: 'in a Spec' },
  ticket: { markdown: true, where: 'on a Ticket' },
  question: { markdown: true, where: 'on a Question' },
  'requirements-list': { markdown: true, where: 'in the requirements list' },
  'accepted-commits': { markdown: false, where: 'in the accepted-commits file' },
  inventory: { markdown: false, where: 'in the inventory' },
  'commit-message': { markdown: false, where: 'in a commit message' },
  'branch-name': { markdown: false, where: 'in a branch name' },
  'pull-request-title': { markdown: false, where: 'in a pull request title' },
};

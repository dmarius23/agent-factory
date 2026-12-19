import type { RequirementsListFacts } from './facts.js';

/** A User story of the Spec of an invented Feature. Its number is the next free one of the Spec. */
export interface InventedUserStory {
  /** What the User story says. Without it, a sentence about the Feature. */
  text?: string;
  /**
   * What the `Traces to:` line under the User story names, as it is written: Requirements such as
   * `REQ-1` and legacy entry points such as `legacy:GET /invoices`. Without it, the User story
   * has no such line.
   */
  tracesTo?: string;
}

/**
 * The text of the Spec of an invented Feature, written by the conventions. Without User stories of
 * its own it has one, S1, which traces to nothing.
 */
export function inventedSpecText(
  title: string,
  userStories: readonly InventedUserStory[] | undefined,
): string {
  const wish = `As a customer, I want ${title.toLowerCase()}, so that the shop works for me.`;
  const written = (userStories ?? [{}]).map((userStory, index) => {
    const line = `- S${index + 1}: ${userStory.text ?? wish}`;
    return userStory.tracesTo === undefined ? line : `${line}\n  Traces to: ${userStory.tracesTo}`;
  });
  return `# ${title}\n\n## User stories\n\n${written.join('\n')}\n`;
}

/** The requirements list of an invented project: one page of the Spec store that declares the given Requirements. */
export function inventedRequirementsList(
  site: string,
  ids: readonly string[],
): RequirementsListFacts {
  const declared = ids.map((id) => `- ${id}: What the shop must do, as ${id} states it.`);
  return {
    text: `# Requirements\n\n${declared.join('\n')}\n`,
    link: `${site}/wiki/spaces/SHOPDOCS/pages/1002`,
  };
}

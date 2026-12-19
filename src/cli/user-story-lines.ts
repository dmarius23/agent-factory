import type { Feature } from '../core/index.js';

/**
 * The User stories of one Feature: a heading, then for each User story one line with its ID and
 * what it says, and under it the Tickets that trace to it.
 */
export function userStoryLines(feature: Feature): string[] {
  if (feature.userStories.length === 0) return ['  User stories: none'];
  return [
    '  User stories:',
    ...feature.userStories.flatMap((userStory) => [
      `    ${userStory.id}  ${userStory.text}`,
      `      Tickets: ${userStory.tickets.length === 0 ? 'none' : userStory.tickets.join(', ')}`,
    ]),
  ];
}

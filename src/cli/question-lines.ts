import type { Feature } from '../core/index.js';

/** The Questions of one Feature, open or answered, and whom each is assigned to. */
export function questionLines(feature: Feature): string[] {
  if (feature.questions.length === 0) return ['  Questions: none'];
  return [
    '  Questions:',
    ...feature.questions.map(
      ({ id, open, assignee }) =>
        `    ${id}  ${open ? 'open' : 'answered'}${assignee === undefined ? '' : `, assigned to ${assignee}`}`,
    ),
  ];
}

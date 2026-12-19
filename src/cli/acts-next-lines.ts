import type { Actor, Feature } from '../core/index.js';

const ROLE_NAMES: Readonly<Record<Actor['role'], string>> = {
  'feature-owner': 'Feature owner',
  'question-assignee': 'Question assignee',
  'spec-approver': 'Spec approver',
  'breakdown-approver': 'breakdown approver',
  'ticket-assignee': 'Ticket assignee',
  reviewer: 'reviewer',
  agent: 'agent',
};

/** Who acts next on a Feature, by role and by person where known, and what it waits on. */
export function actsNextLines({ actsNext }: Feature): string[] {
  if (actsNext.actors.length === 0) return ['  Acts next: nobody'];
  const actors = actsNext.actors.map(
    ({ role, person }) => `${ROLE_NAMES[role]}${person === undefined ? '' : ` ${person.name}`}`,
  );
  return [`  Acts next: ${actors.join(', ')} (waits on ${actsNext.waitingOn})`];
}

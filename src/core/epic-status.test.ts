import { describe, expect, it } from 'vitest';
import { buildProjectSnapshot, inventProject } from './index.js';
import type { InventedTicket } from './index.js';

const now = new Date('2026-12-18T09:30:00Z');

/** The problems about the record of `payments`, an approved Feature with the given Tickets. */
function problemsOf(trackerStatus: string | undefined, ...tickets: InventedTicket[]): string[] {
  const project = inventProject()
    .feature('payments', {
      spec: 'approved',
      breakdown: 'approved',
      ...(trackerStatus === undefined ? {} : { trackerStatus }),
      tickets,
    })
    .build();
  return buildProjectSnapshot({ ...project, now }).problems.map(({ message }) => message);
}

const done: InventedTicket = { work: ['commit-on-default-branch'] };
const inReview: InventedTicket = { work: ['unmerged-branch', 'open-pull-request'] };
const inBuild: InventedTicket = { work: ['unmerged-branch'] };

describe('the status of a Feature record that the Tracker leaves behind what git shows', () => {
  it.each([
    { inTheTracker: 'Ready', tickets: [done, done], moveTo: 'Done', shows: 'shipped' },
    { inTheTracker: 'In build', tickets: [done, done], moveTo: 'Done', shows: 'shipped' },
    { inTheTracker: 'Ready', tickets: [done, inBuild], moveTo: 'In build', shows: 'in build' },
    { inTheTracker: 'Ready', tickets: [done, inReview], moveTo: 'In review', shows: 'in build' },
    { inTheTracker: 'In build', tickets: [inReview], moveTo: 'In review', shows: 'in review' },
  ])(
    'is reported when the Tracker says "$inTheTracker" and git shows $shows',
    ({ inTheTracker, tickets, moveTo }) => {
      const problems = problemsOf(inTheTracker, ...tickets);

      expect(problems).toHaveLength(1);
      expect(problems[0]).toContain(`is "${inTheTracker}"`);
      expect(problems[0]).toContain(`Move the record to "${moveTo}" in the Tracker`);
    },
  );

  it.each([
    { inTheTracker: 'Done', tickets: [done, done] },
    { inTheTracker: 'Ready', tickets: [{}, {}] },
    { inTheTracker: 'In build', tickets: [inBuild] },
    { inTheTracker: 'Done', tickets: [done, inBuild] },
    { inTheTracker: 'Needs info', tickets: [done, done] },
    { inTheTracker: undefined, tickets: [done, done] },
  ])(
    'is no problem when the Tracker says "$inTheTracker" and the Tickets are as given',
    ({ inTheTracker, tickets }) => {
      expect(problemsOf(inTheTracker, ...tickets)).toEqual([]);
    },
  );
});

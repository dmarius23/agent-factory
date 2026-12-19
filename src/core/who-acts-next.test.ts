import { describe, expect, it } from 'vitest';
import { buildProjectSnapshot, featuresWaitingFor, inventProject } from './index.js';
import type { Actor, Feature, InventedFeature, InventedProject, NextActor } from './index.js';

const now = new Date('2026-12-18T09:30:00Z');
const ana = { name: 'Ana Pop', account: '712020:0a1b2c3d' };
const ion = { name: 'Ion Radu', account: 'ionradu' };
const mara = { name: 'Mara Dan', account: '712020:ffee' };

function featureOf(feature: InventedFeature, change?: (p: InventedProject) => void): Feature {
  const project = inventProject().feature('payments', feature).build();
  change?.(project);
  const snapshot = buildProjectSnapshot({ ...project, now });
  return snapshot.features.find(({ name }) => name === 'payments') as Feature;
}

const person = (role: Actor['role'], p: { name: string; account: string }): Actor => ({
  role,
  person: p,
});

describe('who acts next on a Feature', () => {
  it.each<{ situation: string; feature: InventedFeature; expected: NextActor }>([
    {
      situation: 'Needs info, the Question assigned to Mara Dan',
      feature: { questions: [{ open: true, assignee: mara }] },
      expected: { waitingOn: 'people', actors: [person('question-assignee', mara)] },
    },
    {
      situation: 'Needs info, the Question assigned to nobody',
      feature: { questions: [{ open: true, assignee: 'nobody' }] },
      expected: { waitingOn: 'people', actors: [person('spec-approver', ana)] },
    },
    {
      situation: 'Spec in progress',
      feature: { spec: 'written' },
      expected: { waitingOn: 'people', actors: [person('feature-owner', ana)] },
    },
    {
      situation: 'Spec awaiting approval',
      feature: { spec: 'submitted' },
      expected: { waitingOn: 'people', actors: [person('spec-approver', ana)] },
    },
    {
      situation: 'Breakdown awaiting approval, no Tickets yet',
      feature: { spec: 'approved', owner: mara },
      expected: { waitingOn: 'people', actors: [person('feature-owner', mara)] },
    },
    {
      situation: 'Breakdown awaiting approval, Tickets exist',
      feature: { spec: 'approved', tickets: [{}] },
      expected: { waitingOn: 'people', actors: [person('breakdown-approver', ana)] },
    },
    {
      situation: 'Ready with a ready-for-agent Ticket',
      feature: { spec: 'approved', breakdown: 'approved', tickets: [{}] },
      expected: { waitingOn: 'agents', actors: [{ role: 'agent' }] },
    },
    {
      situation: 'In build with a Ticket in build',
      feature: {
        spec: 'approved',
        breakdown: 'approved',
        tickets: [{ work: ['unmerged-branch'] }],
      },
      expected: { waitingOn: 'agents', actors: [{ role: 'agent' }] },
    },
    {
      situation: 'Ready with only a ready-for-human Ticket assigned to Mara Dan',
      feature: {
        spec: 'approved',
        breakdown: 'approved',
        tickets: [{ status: 'Ready for human', assignee: mara }],
      },
      expected: { waitingOn: 'people', actors: [person('ticket-assignee', mara)] },
    },
    {
      situation: 'Ready with only a ready-for-human Ticket assigned to nobody',
      feature: {
        spec: 'approved',
        breakdown: 'approved',
        owner: ion,
        tickets: [{ status: 'Ready for human' }],
      },
      expected: { waitingOn: 'people', actors: [person('feature-owner', ion)] },
    },
    {
      situation: 'a ready-for-agent Ticket blocked by an open Ticket and a ready-for-human Ticket',
      feature: {
        spec: 'approved',
        breakdown: 'approved',
        tickets: [{ status: 'Ready for human', assignee: mara }, { blockedBy: ['payments.T1'] }],
      },
      expected: { waitingOn: 'people', actors: [person('ticket-assignee', mara)] },
    },
    {
      situation: 'In review',
      feature: {
        spec: 'approved',
        breakdown: 'approved',
        tickets: [{ work: ['open-pull-request'] }],
      },
      expected: { waitingOn: 'people', actors: [person('reviewer', ion)] },
    },
    {
      situation: 'Shipped',
      feature: {
        spec: 'approved',
        breakdown: 'approved',
        tickets: [{ work: ['commit-on-default-branch'] }],
      },
      expected: { waitingOn: 'nothing', actors: [] },
    },
  ])('$situation', ({ feature, expected }) => {
    expect(featureOf(feature).actsNext).toEqual(expected);
  });

  it('is Dropped: nobody acts next, and the Feature is not in the counts', () => {
    const project = inventProject().feature('payments', { dropped: true }).build();
    const snapshot = buildProjectSnapshot({ ...project, now });
    expect(snapshot.droppedFeatures[0]?.actsNext).toEqual({ waitingOn: 'nothing', actors: [] });
    expect(snapshot.waitingOn).toEqual({ people: 0, agents: 0, nothing: 0 });
  });
});

describe('where no person is known', () => {
  it.each<{
    situation: string;
    feature: InventedFeature;
    change?: (p: InventedProject) => void;
    role: Actor['role'];
  }>([
    {
      situation: 'a Feature without an owner',
      feature: { owner: 'nobody' },
      role: 'feature-owner',
    },
    {
      situation: 'a Project configuration that lists no Spec approvers',
      feature: { spec: 'submitted' },
      change: (project) => {
        project.configuration.specApprovers = [];
      },
      role: 'spec-approver',
    },
  ])('gives the role for $situation', ({ feature, change, role }) => {
    expect(featureOf(feature, change).actsNext.actors).toEqual([{ role }]);
  });
});

describe('a Blocked Feature', () => {
  it('names whoever acts next on each Feature it waits for', () => {
    const project = inventProject()
      .feature('customers', { spec: 'submitted' })
      .feature('payments', { owner: mara })
      .feature('invoices', { spec: 'written', dependsOn: ['customers@spec-approved'] })
      .build();
    const snapshot = buildProjectSnapshot({ ...project, now });
    const invoices = snapshot.features.find(({ name }) => name === 'invoices') as Feature;
    expect(invoices.waitsFor[0]?.actsNext).toEqual({
      waitingOn: 'people',
      actors: [person('spec-approver', ana)],
    });
    expect(invoices.actsNext).toEqual({
      waitingOn: 'people',
      actors: [person('spec-approver', ana)],
    });
  });

  it('counts as waiting on agents when the Feature it waits for waits on agents', () => {
    const project = inventProject()
      .feature('customers', { spec: 'approved', breakdown: 'approved', tickets: [{}] })
      .feature('invoices', { dependsOn: ['customers@shipped'] })
      .build();
    const snapshot = buildProjectSnapshot({ ...project, now });
    const invoices = snapshot.features.find(({ name }) => name === 'invoices') as Feature;
    expect(invoices.actsNext).toEqual({ waitingOn: 'agents', actors: [{ role: 'agent' }] });
  });
});

describe('the Features that wait on people, on agents and on nothing', () => {
  it('are counted in the snapshot', () => {
    const project = inventProject()
      .feature('payments', { spec: 'submitted' })
      .feature('customers', { spec: 'written' })
      .feature('orders', { spec: 'approved', breakdown: 'approved', tickets: [{}] })
      .feature('shipping', {
        spec: 'approved',
        breakdown: 'approved',
        tickets: [{ work: ['commit-on-default-branch'] }],
      })
      .feature('returns', { dropped: true })
      .build();
    expect(buildProjectSnapshot({ ...project, now }).waitingOn).toEqual({
      people: 2,
      agents: 1,
      nothing: 1,
    });
  });
});

describe('everything that waits for one person', () => {
  const project = inventProject()
    .feature('payments', { spec: 'submitted' })
    .feature('customers', { spec: 'written', owner: mara })
    .feature('orders', { spec: 'submitted', dependsOn: ['payments@spec-approved'] })
    .build();
  const snapshot = buildProjectSnapshot({ ...project, now });
  const namesFor = (who: string): string[] =>
    featuresWaitingFor(snapshot, who).map(({ name }) => name);

  it.each([
    { who: 'Ana Pop', names: ['payments'] },
    { who: '712020:ffee', names: ['customers'] },
    { who: 'Ion Radu', names: [] },
  ])('lists $names for $who', ({ who, names }) => {
    expect(namesFor(who)).toEqual(names);
  });
});

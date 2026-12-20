import { describe, expect, it } from 'vitest';
import { buildProjectSnapshot, inventProject } from '../../core/index.js';
import type { PersonFacts } from '../../core/index.js';
import type { SignIn } from '../operations/sign-ins.js';
import { approvalAnswer } from './fixed-snapshots.js';
import { inboxOf } from './inbox.js';

const NOW = new Date('2026-12-01T10:00:00Z');
const ANA: SignIn = { system: 'Atlassian', state: 'signed-in', identity: 'ana@example.com' };
const ANA_GITHUB: SignIn = { system: 'GitHub', state: 'signed-in', identity: 'ana-pop' };
const ION: PersonFacts = { name: 'Ion Radu', account: 'acc-ion' };

const shop = approvalAnswer();
const inboxFor = (signIns: SignIn[]) =>
  inboxOf({ snapshot: shop.snapshot, configuration: shop.configuration, signIns });

const mine = (signIns: SignIn[]) => inboxFor(signIns).mine.map((i) => `${i.feature} ${i.role}`);

describe('who the person is', () => {
  it.each([
    ['the Atlassian account', [ANA]],
    ['the GitHub login', [ANA_GITHUB]],
    ['both', [ANA, ANA_GITHUB]],
  ])('knows the person by %s: the Spec and the breakdown wait for them', (_, signIns) => {
    expect(mine(signIns)).toEqual([
      'payments spec-approver',
      'customers spec-approver',
      'basket breakdown-approver',
      'shipping feature-owner',
    ]);
  });

  it.each([
    ['another account', [{ ...ANA, identity: 'mara@example.com' }]],
    ['no sign-in', []],
    [
      'a sign-in that is not signed in',
      [{ system: 'Atlassian', state: 'not-signed-in' } as SignIn],
    ],
  ])('finds nothing for the person with %s', (_, signIns) => {
    expect(mine(signIns)).toEqual([]);
  });
});

describe('the items that wait for the person', () => {
  it('asks to approve the Spec, names its version and offers the approval', () => {
    const item = inboxFor([ANA]).mine.find((i) => i.feature === 'payments');
    expect(item).toMatchObject({
      ask: 'Approve version 2 of the Spec of payments, or request changes.',
      approval: 'spec',
      people: ['Ana Pop'],
    });
  });

  it('offers the approval of a breakdown for a breakdown approver', () => {
    const item = inboxFor([ANA]).mine.find((i) => i.feature === 'basket');
    expect(item).toMatchObject({
      ask: 'Approve the breakdown of basket.',
      approval: 'breakdown',
    });
  });

  it('offers a link and no approval where the person is the owner, known by the account of the Tracker', () => {
    const project = inventProject()
      .feature('shipping', { title: 'Shipping', spec: 'written', owner: ION })
      .build();
    const snapshot = buildProjectSnapshot({ ...project, now: NOW });
    const inbox = inboxOf({
      snapshot,
      configuration: project.configuration,
      signIns: [{ ...ANA, identity: 'acc-ion' }],
    });
    expect(inbox.mine).toMatchObject([
      { feature: 'shipping', role: 'feature-owner', ask: 'Finish the Spec of shipping.' },
    ]);
    expect(inbox.mine[0]?.approval).toBeUndefined();
    expect(inbox.mine[0]?.link).toEqual({
      label: 'Open the Feature record',
      href: snapshot.features[0]?.link,
    });
  });
});

describe('everything that waits, grouped by who acts next', () => {
  it('orders the groups: Spec approvers, breakdown approvers, owners, reviewers, assignees, agents', () => {
    const project = inventProject()
      .feature('a-agents', {
        title: 'Agents',
        spec: 'approved',
        breakdown: 'approved',
        tickets: [{ status: 'Ready for agent' }],
      })
      .feature('b-review', {
        title: 'Review',
        spec: 'approved',
        breakdown: 'approved',
        tickets: [{ work: ['open-pull-request'] }],
      })
      .feature('c-owner', { title: 'Owner', spec: 'written', owner: ION })
      .feature('d-spec', { title: 'Spec', spec: 'submitted' })
      .build();
    const snapshot = buildProjectSnapshot({ ...project, now: NOW });
    const inbox = inboxOf({ snapshot, configuration: project.configuration, signIns: [] });
    const groups = inbox.groups.map((g) => `${g.label}: ${g.items.map((i) => i.feature)}`);
    expect(groups).toEqual(
      expect.arrayContaining(['Spec approvers: d-spec', 'Owners: c-owner', 'Agents: a-agents']),
    );
    const order = inbox.groups.map((g) => g.label);
    expect(order).toEqual(
      [
        'Spec approvers',
        'Breakdown approvers',
        'Owners',
        'Reviewers',
        'Assignees',
        'Agents',
      ].filter((label) => (order as string[]).includes(label)),
    );
  });

  it('counts how much waits on people and how much on agents', () => {
    expect(inboxFor([]).waiting).toEqual({ people: 4, agents: 0 });
  });

  it('lists a Feature once in a group, with every person named', () => {
    const group = inboxFor([]).groups.find((g) => g.label === 'Spec approvers');
    expect(group?.items.map((i) => [i.feature, i.people])).toEqual([
      ['payments', ['Ana Pop']],
      ['customers', ['Ana Pop']],
    ]);
  });

  it('does not list a Blocked Feature: the Feature it waits for is listed', () => {
    const project = inventProject()
      .feature('payments', { title: 'Payments', spec: 'submitted' })
      .feature('returns', { title: 'Returns', dependsOn: ['payments@spec-approved'] })
      .build();
    const snapshot = buildProjectSnapshot({ ...project, now: NOW });
    const all = inboxOf({ snapshot, configuration: project.configuration, signIns: [] })
      .groups.flatMap((g) => g.items)
      .map((i) => i.feature);
    expect(all).toEqual(['payments']);
  });
});

describe('a project where nothing waits', () => {
  it('has no items and no counts', () => {
    const project = inventProject()
      .feature('vouchers', { title: 'Vouchers', dropped: true })
      .build();
    const snapshot = buildProjectSnapshot({ ...project, now: NOW });
    const inbox = inboxOf({ snapshot, configuration: project.configuration, signIns: [ANA] });
    expect(inbox.mine).toEqual([]);
    expect(inbox.groups).toEqual([]);
    expect(inbox.waiting).toEqual({ people: 0, agents: 0 });
  });
});

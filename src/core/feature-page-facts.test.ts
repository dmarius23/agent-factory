import { describe, expect, it } from 'vitest';
import { buildProjectSnapshot, inventProject } from './index.js';

const now = new Date('2026-12-18T09:30:00Z');

describe('what the Feature page needs of the project snapshot', () => {
  it('gives the answer of an answered Question and none for an open one', () => {
    const project = inventProject()
      .feature('payments', {
        questions: [{ open: false, answer: 'Cards and bank transfer.' }, { open: true }],
      })
      .build();
    const { features } = buildProjectSnapshot({ ...project, now });
    expect(features[0]?.questions.map(({ id, answer }) => ({ id, answer }))).toEqual([
      { id: 'payments.Q1', answer: 'Cards and bank transfer.' },
      { id: 'payments.Q2' },
    ]);
  });

  it('gives the pull request that cites a Ticket, and none for a Ticket without one', () => {
    const project = inventProject()
      .feature('payments', {
        tickets: [{ work: ['open-pull-request'] }, {}],
      })
      .build();
    const { features } = buildProjectSnapshot({ ...project, now });
    expect(features[0]?.tickets.map(({ id, pullRequest }) => ({ id, pullRequest }))).toEqual([
      {
        id: 'payments.T1',
        pullRequest: {
          title: 'payments.T1 Part 1 of payments',
          link: 'https://github.com/acme/shop/pull/1',
        },
      },
      { id: 'payments.T2' },
    ]);
  });

  it('gives the owner and the Spec of a Feature, and neither for a Feature without them', () => {
    const project = inventProject()
      .feature('payments', { title: 'Invoices', spec: 'approved-then-edited' })
      .feature('shipping', { owner: 'nobody' })
      .build();
    const { features } = buildProjectSnapshot({ ...project, now });
    expect(features.map(({ name, owner, spec }) => ({ name, owner, spec }))).toEqual([
      {
        name: 'payments',
        owner: { name: 'Ana Pop', account: '712020:0a1b2c3d' },
        spec: {
          link: 'https://example.atlassian.net/wiki/spaces/SHOPDOCS/pages/2001',
          version: '2',
          editedAt: '2026-12-05T09:00:00Z',
          editedBy: 'Ana Pop',
        },
      },
      { name: 'shipping' },
    ]);
  });
});

import { describe, expect, it } from 'vitest';
import { buildProjectSnapshot, inventProject } from './index.js';
import type { InventedProject, ProjectSnapshot } from './index.js';

const now = new Date('2026-12-18T09:30:00Z');

/** The problems of a project, as its snapshot lists them. */
function problemsOf(project: InventedProject): ProjectSnapshot['problems'] {
  return buildProjectSnapshot({ ...project, now }).problems;
}

/** Two artifacts of each kind that carry the same ID, with the problem that names both. */
const sameIdOnTwo: {
  artifacts: string;
  project: () => InventedProject;
  id: string;
  message: string;
  link: string;
}[] = [
  {
    artifacts: 'Features',
    project: () => inventProject().feature('payments').feature('payments').build(),
    id: 'payments',
    message:
      'More than one Feature has the ID payments: https://example.atlassian.net/browse/SHOP-1 and https://example.atlassian.net/browse/SHOP-2. Keep the ID on one of them and give every other one an ID of its own, so that a link to payments has one end.',
    link: 'https://example.atlassian.net/browse/SHOP-1',
  },
  {
    artifacts: 'Tickets',
    project: () =>
      inventProject()
        .feature('payments', {
          spec: 'approved',
          tickets: [
            { text: 'payments.T1\n\nTraces to: payments/S1\n\nTake a card payment.' },
            { text: 'payments.T1\n\nTraces to: payments/S1\n\nRefund a card payment.' },
          ],
        })
        .build(),
    id: 'payments.T1',
    message:
      'More than one Ticket has the ID payments.T1: https://example.atlassian.net/browse/SHOP-2 and https://example.atlassian.net/browse/SHOP-3. Keep the ID on one of them and give every other one an ID of its own, so that a link to payments.T1 has one end.',
    link: 'https://example.atlassian.net/browse/SHOP-2',
  },
  {
    artifacts: 'Questions',
    project: () =>
      inventProject()
        .feature('payments', {
          questions: [
            { open: false, text: 'payments.Q1\n\nWhich cards does the shop take?' },
            { open: false, text: 'payments.Q1\n\nWhich currencies does the shop take?' },
          ],
        })
        .build(),
    id: 'payments.Q1',
    message:
      'More than one Question has the ID payments.Q1: https://example.atlassian.net/browse/SHOP-2 and https://example.atlassian.net/browse/SHOP-3. Keep the ID on one of them and give every other one an ID of its own, so that a link to payments.Q1 has one end.',
    link: 'https://example.atlassian.net/browse/SHOP-2',
  },
  {
    artifacts: 'User stories of one Spec',
    project: () => {
      const project = inventProject().feature('payments', { spec: 'written' }).build();
      const [spec] = project.sources.specStore.specs;
      if (spec !== undefined) {
        spec.text =
          '# Invoices and payments\nSource: Written.\n- S1: As a customer, I want to pay by card.\n- S1: As a customer, I want to see my invoices.\n';
      }
      return project;
    },
    id: 'payments/S1',
    message:
      'More than one User story has the ID payments/S1: line 3 of https://example.atlassian.net/wiki/spaces/SHOPDOCS/pages/2001 and line 4 of https://example.atlassian.net/wiki/spaces/SHOPDOCS/pages/2001. Keep the ID on one of them and give every other one an ID of its own, so that a link to payments/S1 has one end.',
    link: 'https://example.atlassian.net/wiki/spaces/SHOPDOCS/pages/2001',
  },
  {
    artifacts: 'Requirements',
    project: () => inventProject().requirements('REQ-1', 'REQ-2', 'REQ-1').build(),
    id: 'REQ-1',
    message:
      'More than one Requirement has the ID REQ-1: line 3 of https://example.atlassian.net/wiki/spaces/SHOPDOCS/pages/1002 and line 5 of https://example.atlassian.net/wiki/spaces/SHOPDOCS/pages/1002. Keep the ID on one of them and give every other one an ID of its own, so that a link to REQ-1 has one end.',
    link: 'https://example.atlassian.net/wiki/spaces/SHOPDOCS/pages/1002',
  },
];

describe('the same ID on two artifacts', () => {
  it.each(sameIdOnTwo)(
    'is one problem that names both $artifacts',
    ({ project, id, message, link }) => {
      expect(problemsOf(project())).toEqual([
        { code: 'id-on-two-artifacts', severity: 'error', artifact: id, message, link },
      ]);
    },
  );

  it('is one problem that names all of them when three artifacts carry the ID', () => {
    const project = inventProject()
      .feature('payments')
      .feature('payments')
      .feature('payments')
      .build();

    expect(problemsOf(project).map((problem) => problem.message)).toEqual([
      'More than one Feature has the ID payments: https://example.atlassian.net/browse/SHOP-1, https://example.atlassian.net/browse/SHOP-2 and https://example.atlassian.net/browse/SHOP-3. Keep the ID on one of them and give every other one an ID of its own, so that a link to payments has one end.',
    ]);
  });

  it('is no problem for the same number in two Features', () => {
    const project = inventProject()
      .feature('payments', { spec: 'approved', tickets: [{}], questions: [{ open: false }] })
      .feature('customers', { spec: 'approved', tickets: [{}], questions: [{ open: false }] })
      .build();

    expect(problemsOf(project)).toEqual([]);
  });
});

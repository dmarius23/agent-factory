import { describe, expect, it } from 'vitest';
import { buildProjectSnapshot, inventProject } from './index.js';
import type { InventedFeature, SnapshotProblem } from './index.js';

const now = new Date('2026-12-18T09:30:00Z');

describe('reading the text of the artifacts through the parser of conventions', () => {
  it('reads a Ticket ID in the form the parser gives it, without leading zeros', () => {
    const project = inventProject()
      .feature('payments', {
        spec: 'approved',
        tickets: [{ text: 'payments.T007\n\nRefund an invoice.' }],
      })
      .build();

    const snapshot = buildProjectSnapshot({ ...project, now });

    expect(snapshot.features[0]?.tickets.map((ticket) => ticket.id)).toEqual(['payments.T7']);
  });

  it('finds no problem in a project that is written by the conventions', () => {
    const project = inventProject()
      .feature('payments', {
        spec: 'approved',
        tickets: [{ title: 'Send an invoice' }],
        questions: [{ open: false }],
      })
      .build();

    const snapshot = buildProjectSnapshot({ ...project, now });

    expect(snapshot.problems).toEqual([]);
  });

  const brokenArtifacts: {
    artifact: string;
    payments: InventedFeature;
    problem: SnapshotProblem;
  }[] = [
    {
      artifact: 'a Feature record without its Feature line',
      payments: { record: 'Invoices and how they are paid.' },
      problem: {
        code: 'feature-line-missing',
        severity: 'error',
        message:
          'A Feature record opens with the line "Feature: <short name>", for example "Feature: payments". Write it as the first line.',
        place: { line: 1, column: 1, length: 31 },
        link: 'https://example.atlassian.net/browse/SHOP-1',
      },
    },
    {
      artifact: 'a Depends on line of a Feature record',
      payments: { record: 'Feature: payments\nDepends on: customers@approved\n' },
      problem: {
        code: 'depends-on-stage-unknown',
        severity: 'error',
        message:
          '"approved" is not a stage. The stages are "spec-approved", "breakdown-approved" and "shipped".',
        place: { line: 2, column: 23, length: 8 },
        link: 'https://example.atlassian.net/browse/SHOP-1',
      },
    },
    {
      artifact: 'a Ticket that does not open with its Ticket ID',
      payments: { tickets: [{ text: 'Refund an invoice.' }] },
      problem: {
        code: 'ticket-first-line-not-id',
        severity: 'error',
        message:
          'A Ticket opens with its Ticket ID alone on the first line, for example "payments.T3": the short name of its Feature, a dot, a capital T and a number from 1. Write it as the first line.',
        place: { line: 1, column: 1, length: 18 },
        link: 'https://example.atlassian.net/browse/SHOP-2',
      },
    },
    {
      artifact: 'a Question that does not open with its Question ID',
      payments: { questions: [{ open: true, text: 'Which currencies do we invoice in?' }] },
      problem: {
        code: 'question-first-line-not-id',
        severity: 'error',
        message:
          'A Question opens with its Question ID alone on the first line, for example "payments.Q2": the short name of its Feature, a dot, a capital Q and a number from 1. Write it as the first line.',
        place: { line: 1, column: 1, length: 34 },
        link: 'https://example.atlassian.net/browse/SHOP-2',
      },
    },
  ];

  it.each(brokenArtifacts)(
    'passes on the problem the parser finds in $artifact, with the link of the artifact',
    ({ payments, problem }) => {
      const project = inventProject().feature('payments', payments).build();

      const snapshot = buildProjectSnapshot({ ...project, now });

      expect(snapshot.problems).toEqual([problem]);
    },
  );

  it('leaves out a Feature whose record does not give its short name', () => {
    const project = inventProject()
      .feature('payments', { record: 'Invoices and how they are paid.' })
      .feature('customers')
      .build();

    const snapshot = buildProjectSnapshot({ ...project, now });

    expect(snapshot.features.map((feature) => feature.name)).toEqual(['customers']);
  });
});

describe('building the project snapshot only computes', () => {
  it('carries the current time that was passed in', () => {
    const project = inventProject().feature('payments').build();

    const snapshot = buildProjectSnapshot({ ...project, now: new Date('2026-12-18T09:30:00Z') });

    expect(snapshot.builtAt).toBe('2026-12-18T09:30:00.000Z');
  });

  it('gives the same snapshot for the same facts', () => {
    const project = inventProject()
      .feature('payments', { spec: 'approved', tickets: [{ title: 'Send an invoice' }] })
      .feature('customers', {
        spec: 'submitted',
        questions: [{ open: true, text: 'Who may see a customer?' }],
      })
      .build();

    const first = buildProjectSnapshot({ ...project, now });
    const second = buildProjectSnapshot({ ...project, now });

    expect(second).toEqual(first);
  });

  it('changes nothing in the facts it is given', () => {
    const describeProject = () =>
      inventProject()
        .feature('payments', { spec: 'approved', tickets: [{ title: 'Send an invoice' }] })
        .feature('customers', { spec: 'written', questions: [{ open: true }] });
    const project = describeProject().build();

    buildProjectSnapshot({ ...project, now });

    expect(project).toEqual(describeProject().build());
  });

  it('keeps nothing of one project when it builds the snapshot of the next', () => {
    const first = inventProject()
      .feature('payments', { spec: 'approved', tickets: [{ text: 'Refund an invoice.' }] })
      .build();
    const next = inventProject().feature('customers').build();

    buildProjectSnapshot({ ...first, now });
    const snapshot = buildProjectSnapshot({ ...next, now });

    expect(snapshot).toEqual({
      features: [
        {
          name: 'customers',
          title: 'Customers',
          status: 'spec-in-progress',
          owner: { name: 'Ana Pop', account: '712020:0a1b2c3d' },
          actsNext: {
            waitingOn: 'people',
            actors: [
              { role: 'feature-owner', person: { name: 'Ana Pop', account: '712020:0a1b2c3d' } },
            ],
          },
          tickets: [],
          questions: [],
          ticketsDone: 0,
          ticketsTotal: 0,
          userStories: [],
          blocked: false,
          drift: false,
          dependenciesUnknown: [],
          dependsOn: [],
          openQuestions: 0,
          waitsFor: [],
          waitedForBy: [],
          link: 'https://example.atlassian.net/browse/SHOP-1',
        },
      ],
      droppedFeatures: [],
      problems: [],
      requirements: [],
      legacyEntryPoints: [],
      commits: [],
      exemptCommits: [],
      driftedFeatures: 0,
      waitingOn: { people: 1, agents: 0, nothing: 0 },
      unknownFeatures: 0,
      sources: [
        { source: 'tracker', read: true },
        { source: 'spec-store', read: true },
        { source: 'approvals', read: true },
        { source: 'code', read: true },
      ],
      builtAt: '2026-12-18T09:30:00.000Z',
    });
  });
});

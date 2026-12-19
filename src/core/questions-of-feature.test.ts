import { describe, expect, it } from 'vitest';
import { buildProjectSnapshot, inventProject } from './index.js';

const now = new Date('2026-12-18T09:30:00Z');
const mara = { name: 'Mara Dan', account: '712020:ffee' };

describe('the Questions of a Feature in the project snapshot', () => {
  it('lists each Question with whether it is open, and who it is assigned to', () => {
    const project = inventProject()
      .feature('payments', {
        questions: [{ open: true, assignee: mara }, { open: false }],
      })
      .feature('customers')
      .build();

    const { features } = buildProjectSnapshot({ ...project, now });

    expect(features.map(({ name, questions }) => ({ name, questions }))).toEqual([
      {
        name: 'payments',
        questions: [
          { id: 'payments.Q1', open: true, assignee: 'Mara Dan', link: expect.any(String) },
          { id: 'payments.Q2', open: false, assignee: 'Ana Pop', link: expect.any(String) },
        ],
      },
      { name: 'customers', questions: [] },
    ]);
  });
});

describe('the open Questions of a Feature after its Spec is approved', () => {
  it.each([
    { spec: 'none', status: 'needs-info', openQuestions: 2 },
    { spec: 'approved', status: 'ready', openQuestions: 1 },
    { spec: 'approved', status: 'ready', openQuestions: 0 },
  ] as const)(
    'counts $openQuestions open Questions and keeps the status $status (Spec $spec)',
    ({ spec, status, openQuestions }) => {
      const questions = [
        ...Array.from({ length: openQuestions }, () => ({ open: true })),
        { open: false },
      ];
      const project = inventProject()
        .feature('payments', {
          spec,
          breakdown: spec === 'approved' ? 'approved' : 'not-approved',
          questions,
        })
        .build();

      const { features } = buildProjectSnapshot({ ...project, now });

      expect(features.map((f) => [f.status, f.openQuestions])).toEqual([[status, openQuestions]]);
    },
  );
});

import { describe, expect, it } from 'vitest';
import { nextFreeNumber } from './index.js';
import type { NumberedKind } from './index.js';

describe('the next free number, from the IDs already used', () => {
  const mixed = ['payments.T2', 'payments.Q9', 'payments/S30', 'S31', 'REQ-40', 'payments.t50', ''];

  const answers: { name: string; kind: NumberedKind; used: string[]; next: number }[] = [
    {
      name: 'the highest Ticket number plus one, so that a gap is never filled again',
      kind: 'ticket',
      used: ['payments.T1', 'payments.T2', 'payments.T7'],
      next: 8,
    },
    { name: '1 for the first Ticket', kind: 'ticket', used: [], next: 1 },
    { name: '1 for the first Question', kind: 'question', used: [], next: 1 },
    { name: '1 for the first User story', kind: 'user-story', used: [], next: 1 },
    { name: '1 for the first Requirement', kind: 'requirement', used: [], next: 1 },
    {
      name: 'the highest Question number plus one',
      kind: 'question',
      used: ['payments.Q1', 'payments.Q2'],
      next: 3,
    },
    {
      name: 'the highest User story number plus one, from IDs written as inside the Spec',
      kind: 'user-story',
      used: ['S1', 'S2', 'S3'],
      next: 4,
    },
    {
      name: 'the highest User story number plus one, from IDs written as cited from outside',
      kind: 'user-story',
      used: ['payments/S1', 'payments/S9'],
      next: 10,
    },
    {
      name: 'the highest Requirement number plus one',
      kind: 'requirement',
      used: ['REQ-1', 'REQ-2', 'REQ-5'],
      next: 6,
    },
    {
      name: 'worked out from Requirement numbers as numbers, whatever their leading zeros',
      kind: 'requirement',
      used: ['REQ-9', 'REQ-012'],
      next: 13,
    },
    {
      name: 'worked out from Ticket numbers as numbers, whatever their leading zeros',
      kind: 'ticket',
      used: ['payments.T03', 'payments.T2'],
      next: 4,
    },
    { name: 'for a Ticket, blind to other IDs and to text that is no ID', kind: 'ticket', used: mixed, next: 3 },
    { name: 'for a Question, blind to other IDs', kind: 'question', used: mixed, next: 10 },
    { name: 'for a User story, blind to other IDs', kind: 'user-story', used: mixed, next: 32 },
    { name: 'for a Requirement, blind to other IDs', kind: 'requirement', used: mixed, next: 41 },
    {
      name: 'for a Ticket, blind to an ID whose short name is too long to be one',
      kind: 'ticket',
      used: ['payments.T2', `${'a'.repeat(41)}.T9`],
      next: 3,
    },
  ];

  it.each(answers)('is $name', ({ kind, used, next }) => {
    expect(nextFreeNumber(kind, used)).toBe(next);
  });
});

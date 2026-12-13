import { describe, expect, it } from 'vitest';
import { nextFreeNumber } from './index.js';

describe('the next free number, from the IDs already used', () => {
  it('is the highest number used plus one, so that a gap is never filled again', () => {
    expect(nextFreeNumber('ticket', ['payments.T1', 'payments.T2', 'payments.T7'])).toBe(8);
  });

  it.each(['ticket', 'question', 'user-story', 'requirement'] as const)(
    'is 1 for the first %s',
    (kind) => {
      expect(nextFreeNumber(kind, [])).toBe(1);
    },
  );

  it('is answered for Questions', () => {
    expect(nextFreeNumber('question', ['payments.Q1', 'payments.Q2'])).toBe(3);
  });

  it('is answered for User stories, written as inside their Spec or as cited from outside', () => {
    expect(nextFreeNumber('user-story', ['S1', 'S2', 'S3'])).toBe(4);
    expect(nextFreeNumber('user-story', ['payments/S1', 'payments/S9'])).toBe(10);
  });

  it('is answered for Requirements', () => {
    expect(nextFreeNumber('requirement', ['REQ-1', 'REQ-2', 'REQ-5'])).toBe(6);
  });

  it('compares numbers as numbers, whatever their leading zeros', () => {
    expect(nextFreeNumber('requirement', ['REQ-9', 'REQ-012'])).toBe(13);
    expect(nextFreeNumber('ticket', ['payments.T03', 'payments.T2'])).toBe(4);
  });

  it('ignores the IDs of other kinds of artifact and text that is no ID', () => {
    const used = ['payments.T2', 'payments.Q9', 'payments/S30', 'S31', 'REQ-40', 'payments.t50', ''];

    expect(nextFreeNumber('ticket', used)).toBe(3);
    expect(nextFreeNumber('question', used)).toBe(10);
    expect(nextFreeNumber('user-story', used)).toBe(32);
    expect(nextFreeNumber('requirement', used)).toBe(41);
  });
});

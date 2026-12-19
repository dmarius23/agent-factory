import { describe, expect, it } from 'vitest';
import { run } from './run.js';

/** What `agent-factory status <feature>` prints about the Feature of the sample project, under the two lines that open every run. */
function statusOf(feature: string): { exitCode: number; printed: string[]; errors: string[] } {
  const printed: string[] = [];
  const errors: string[] = [];
  const exitCode = run(['status', feature, '--sample'], {
    print: (line) => printed.push(line),
    printError: (line) => errors.push(line),
  });
  return { exitCode, printed: printed.slice(2), errors };
}

describe('agent-factory status <feature>, once the breakdown of the Feature is approved', () => {
  it.each([
    { feature: 'search', firstLine: 'search  Ready (0 of 2 Tickets done)' },
    { feature: 'basket', firstLine: 'basket  In build (1 of 3 Tickets done)' },
    { feature: 'checkout', firstLine: 'checkout  In review (1 of 2 Tickets done)' },
    { feature: 'reviews', firstLine: 'reviews  Shipped (2 of 2 Tickets done)' },
  ])(
    'prints the Feature status of "$feature" and how many of its Tickets are done',
    ({ feature, firstLine }) => {
      expect(statusOf(feature).printed[0]).toBe(firstLine);
    },
  );

  it('does not count the Ticket closed as wontfix, and still lists it', () => {
    expect(statusOf('reviews').printed).toEqual([
      'reviews  Shipped (2 of 2 Tickets done)',
      '  Acts next: nobody',
      '  reviews.T1  done     Write a review',
      '  reviews.T2  done     Show the reviews of a product',
      '  reviews.T3  wontfix  Import reviews from the old shop',
      '  Spec: version 1 approved by Ana Pop on 2026-12-03 at 09:00 UTC',
      '  Breakdown: approved by Ana Pop on 2026-12-04 at 09:00 UTC',
      '  User stories:',
      '    reviews/S1  As a customer, I want product reviews, so that the shop works for me.',
      '      Tickets: reviews.T1, reviews.T2, reviews.T3',
      '  Questions: none',
    ]);
  });
});

describe('agent-factory status <feature> for a Dropped Feature', () => {
  it('prints that the Feature is Dropped, without a count of its Tickets, and exits with 0', () => {
    const { exitCode, printed, errors } = statusOf('vouchers');

    expect(exitCode).toBe(0);
    expect(errors).toEqual([]);
    expect(printed).toEqual([
      'vouchers  Dropped',
      '  Acts next: nobody',
      '  Spec: not approved',
      '  Breakdown: not approved',
      '  User stories: none',
      '  Questions: none',
    ]);
  });
});

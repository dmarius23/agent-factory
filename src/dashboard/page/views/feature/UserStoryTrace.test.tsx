import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { buildProjectSnapshot, inventProject } from '../../../../core/index.js';
import { UserStoriesSection } from './UserStoriesSection.js';

function payments() {
  const snapshot = buildProjectSnapshot({
    ...inventProject()
      .requirements('REQ-12')
      .feature('payments', {
        spec: 'approved',
        userStories: [
          { text: 'As a clerk, I want invoices listed.', tracesTo: 'legacy:GET /invoices' },
          { text: 'As a customer, I want to pay.', tracesTo: 'REQ-12' },
          { text: 'As a clerk, I want a refund.' },
        ],
      })
      .build(),
    now: new Date('2026-12-01T10:00:00Z'),
  });
  const feature = snapshot.features.find(({ name }) => name === 'payments');
  if (feature === undefined) throw new Error('no payments');
  return feature;
}

describe('the trace of a User story', () => {
  it.each([
    ['payments/S1', 'Traces to: legacy:GET /invoices'],
    ['payments/S2', 'Traces to: REQ-12'],
    ['payments/S3', 'Traces to: nothing'],
  ])('is shown under %s', (id, line) => {
    render(<UserStoriesSection feature={payments()} />);

    expect(within(screen.getByRole('listitem', { name: id })).getByText(line)).toBeInTheDocument();
  });
});

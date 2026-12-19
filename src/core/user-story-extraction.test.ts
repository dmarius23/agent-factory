import { describe, expect, it } from 'vitest';
import { buildProjectSnapshot, inventProject } from './index.js';
import type { InventedUserStory } from './index.js';

const now = new Date('2026-12-18T09:30:00Z');

function storiesOf(userStories: InventedUserStory[]) {
  const project = inventProject()
    .feature('billing', {
      spec: 'written',
      source: 'Extracted from legacy-billing@4f2a9c1 (src/Invoices)',
      userStories,
      questions: [{ open: true }, { open: false }],
    })
    .build();
  return buildProjectSnapshot({ ...project, now }).features[0]?.userStories;
}

describe('what a User story of an extracted Spec carries in the snapshot', () => {
  it('carries the pieces of its Evidence line, in the order written', () => {
    expect(
      storiesOf([{ evidence: 'src/Invoices/Numbering.cs; docs/billing.md#Numbering' }])?.[0],
    ).toMatchObject({ evidence: ['src/Invoices/Numbering.cs', 'docs/billing.md#Numbering'] });
  });

  it('carries the Question its Open line names', () => {
    expect(storiesOf([{ evidence: 'src/A.cs', open: 'billing.Q1' }])?.[0]).toMatchObject({
      openQuestions: ['billing.Q1'],
    });
  });

  it('carries the Question its Decided by line names', () => {
    expect(storiesOf([{ evidence: 'src/A.cs', decidedBy: 'billing.Q2' }])?.[0]).toMatchObject({
      decidedBy: ['billing.Q2'],
    });
  });

  it('leaves the three out of a User story that has no such line', () => {
    const [story] = storiesOf([{ tracesTo: 'legacy:GET /invoices' }]) ?? [];
    expect(story).not.toHaveProperty('evidence');
    expect(story).not.toHaveProperty('openQuestions');
    expect(story).not.toHaveProperty('decidedBy');
  });
});

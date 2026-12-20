import { describe, expect, it } from 'vitest';
import { buildProjectSnapshot, inventProject } from './index.js';

const now = new Date('2026-12-18T09:30:00Z');

describe('the owner of a Feature in the project snapshot', () => {
  it('is the person the Tracker names, with the account', () => {
    const project = inventProject()
      .feature('payments', { owner: { name: 'Ion Radu', account: 'acc-ion' } })
      .build();

    const payments = buildProjectSnapshot({ ...project, now }).features[0];

    expect(payments?.owner).toEqual({ name: 'Ion Radu', account: 'acc-ion' });
  });

  it('is left out when the Tracker names nobody', () => {
    const project = inventProject().feature('payments', { owner: 'nobody' }).build();

    const payments = buildProjectSnapshot({ ...project, now }).features[0];

    expect(payments).not.toHaveProperty('owner');
  });
});

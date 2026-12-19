import { describe, expect, it } from 'vitest';
import { createSourceRegistry, inventProject } from '../index.js';
import { run } from './run.js';

const FILES: Record<string, string> = {
  'docs/agents/issue-tracker.md': `---
tracker:
  kind: jira
  site: example.atlassian.net
  project: SHOP
spec-store:
  kind: confluence
  site: example.atlassian.net
  space: SHOPDOCS
  parent-page: 1001
code:
  git-host: github
  repository: acme/shop
  default-branch: main
---
`,
  'docs/agents/triage-labels.md': `---
ticket-statuses:
  needs-triage: Draft
  needs-info: Needs info
  ready-for-agent: Ready for agent
  ready-for-human: Ready for human
  wontfix: Won't do
  in-build: In build
  in-review: In review
  done: Done
---
`,
  'docs/agents/agent-factory.md': `---
spec-approvers:
  - name: Ana Pop
    tracker-account: 712020:0a1b2c3d
breakdown-approvers:
  - name: Ana Pop
    tracker-account: 712020:0a1b2c3d
ticket-movers:
  - name: Ana Pop
    tracker-account: 712020:0a1b2c3d
---
`,
};

function status(...args: string[]) {
  const { unreadable: _unreadable, ...facts } = inventProject()
    .feature('payments', {
      spec: 'approved',
      userStories: [{ tracesTo: 'legacy:GET /invoices' }],
    })
    .feature('customers', { spec: 'approved' })
    .feature('returns', { spec: 'approved' })
    .inventory(
      { name: 'GET /invoices', feature: 'payments' },
      { name: 'POST /invoices', feature: 'payments' },
      { name: 'GET /customers', feature: 'customers' },
    )
    .build().sources;
  const registry = createSourceRegistry();
  registry.register('tracker', 'jira', () => ({ facts: { tracker: facts.tracker } }));
  registry.register('spec-store', 'confluence', () => ({
    facts: { specStore: facts.specStore, approvals: facts.approvals },
  }));
  registry.register('code', 'github', () => ({ facts: { code: facts.code } }));
  const printed: string[] = [];
  const errors: string[] = [];
  const exitCode = run(
    ['status', ...args],
    { print: (line) => printed.push(line), printError: (line) => errors.push(line) },
    { readFile: (path) => FILES[path], sources: registry },
  );
  return { exitCode, printed, errors };
}

describe('agent-factory status with an inventory of legacy entry points', () => {
  it('shows the coverage of each Feature that has entry points, and exits with 0 whatever the gaps', () => {
    const { exitCode, printed, errors } = status();

    expect(errors).toEqual([]);
    expect(exitCode).toBe(0);
    expect(printed.filter((line) => line.includes('Coverage'))).toEqual([
      '  Coverage: 1 of 2 entry points covered, 1 gap',
      '  Coverage: 0 of 1 entry points covered, 1 gap',
    ]);
  });

  it('shows the coverage under the Feature it belongs to, and none under a Feature without entry points', () => {
    const { printed } = status();
    const lines = printed.filter((line) => /^\S|Coverage/.test(line) && !line.startsWith('Waits'));

    expect(lines.map((line) => line.trim().split('  ')[0])).toEqual([
      'payments',
      'Coverage: 1 of 2 entry points covered, 1 gap',
      'customers',
      'Coverage: 0 of 1 entry points covered, 1 gap',
      'returns',
    ]);
  });
});

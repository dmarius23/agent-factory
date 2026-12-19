import { describe, expect, it } from 'vitest';
import { parseProjectConfiguration } from './index.js';
import type { ProjectConfigurationFiles } from './index.js';

const WITHOUT_DRIFT: ProjectConfigurationFiles = {
  issueTracker: `---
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
  triageLabels: `---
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
  agentFactory: `---
spec-approvers:
  - name: Ana Pop
    git-host-account: anapop
breakdown-approvers:
  - name: Ana Pop
    git-host-account: anapop
ticket-movers:
  - name: Ana Pop
    git-host-account: anapop
---
`,
};

const parse = (drift?: string) =>
  parseProjectConfiguration(drift === undefined ? WITHOUT_DRIFT : { ...WITHOUT_DRIFT, drift });

describe('the drift file docs/agents/drift.md in the Project configuration', () => {
  it('is not there in a project without it: no drift settings and no problem', () => {
    const parsed = parse();

    expect(parsed.configuration.drift).toBeUndefined();
    expect(parsed.problems).toEqual([]);
  });

  it('is read with every key it holds', () => {
    const parsed = parse(`---
drift-since: 4f2a9c1d8e7b6a5f4e3d2c1b0a9f8e7d6c5b4a39
exempt-types:
  - chore
  - docs
ignored-paths:
  - docs/**
  - .github/**
accepted-commits-file: docs/drift/accepted.md
---

# Drift checks
`);

    expect(parsed.problems).toEqual([]);
    expect(parsed.configuration.drift).toEqual({
      since: '4f2a9c1d8e7b6a5f4e3d2c1b0a9f8e7d6c5b4a39',
      exemptTypes: ['chore', 'docs'],
      ignoredPaths: ['docs/**', '.github/**'],
      acceptedCommitsFile: 'docs/drift/accepted.md',
    });
  });

  it('takes the default exempt types, no ignored paths and the default accepted-commits file when the keys are left out', () => {
    const parsed = parse('---\ndrift-since: 4f2a9c1\n---\n');

    expect(parsed.problems).toEqual([]);
    expect(parsed.configuration.drift).toEqual({
      since: '4f2a9c1',
      exemptTypes: ['chore', 'ci', 'build', 'style'],
      ignoredPaths: [],
      acceptedCommitsFile: 'docs/agents/accepted-commits.md',
    });
  });

  it.each([
    {
      name: 'has no baseline',
      text: '---\nexempt-types:\n  - chore\n---\n',
      code: 'configuration-key-missing',
      key: 'drift-since',
    },
    {
      name: 'has no block',
      text: '# Drift checks\n',
      code: 'configuration-block-missing',
      key: undefined,
    },
    {
      name: 'writes the exempt types as one text',
      text: '---\ndrift-since: 4f2a9c1\nexempt-types: chore\n---\n',
      code: 'configuration-value-wrong-kind',
      key: 'exempt-types',
    },
  ])('is reported as an error with no drift settings when it $name', ({ text, code, key }) => {
    const parsed = parse(text);

    expect(parsed.configuration.drift).toBeUndefined();
    expect(parsed.problems.map((p) => [p.code, p.severity, p.file, p.key])).toEqual([
      [code, 'error', 'docs/agents/drift.md', key],
    ]);
  });

  it('warns about a key it does not know', () => {
    const parsed = parse('---\ndrift-since: 4f2a9c1\ndrift-from: 1\n---\n');

    expect(parsed.problems.map((p) => [p.code, p.severity, p.key])).toEqual([
      ['configuration-key-unknown', 'warning', 'drift-from'],
    ]);
  });
});

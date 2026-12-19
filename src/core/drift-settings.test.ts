import { describe, expect, it } from 'vitest';
import { parseProjectConfiguration } from '../conventions/index.js';
import { driftSettingsOf } from './drift-settings.js';

const FILES = {
  issueTracker:
    '---\ntracker:\n  kind: local-markdown\n  folder: .scratch\nspec-store:\n  kind: repository-files\n  folder: docs/specs\ncode:\n  git-host: github\n  repository: acme/shop\n  default-branch: main\n---\n',
  triageLabels:
    '---\nticket-statuses:\n  needs-triage: a\n  needs-info: b\n  ready-for-agent: c\n  ready-for-human: d\n  wontfix: e\n  in-build: f\n  in-review: g\n  done: h\n---\n',
  agentFactory:
    '---\nspec-approvers:\n  - name: Ana Pop\n    git-host-account: anapop\nbreakdown-approvers:\n  - name: Ana Pop\n    git-host-account: anapop\nticket-movers:\n  - name: Ana Pop\n    git-host-account: anapop\n---\n',
};

describe('the drift settings of a Project configuration', () => {
  it('say drift is not set up for a project without the drift file, and no rule runs', () => {
    const { configuration, problems } = parseProjectConfiguration(FILES);

    expect(problems).toEqual([]);
    expect(driftSettingsOf(configuration)).toEqual({ setUp: false });
  });

  it('carry the baseline, exempt types, ignored paths and accepted-commits file of the drift file', () => {
    const { configuration } = parseProjectConfiguration({
      ...FILES,
      drift: '---\ndrift-since: 4f2a9c1\nignored-paths:\n  - docs/**\n---\n',
    });

    expect(driftSettingsOf(configuration)).toEqual({
      setUp: true,
      since: '4f2a9c1',
      exemptTypes: ['chore', 'ci', 'build', 'style'],
      ignoredPaths: ['docs/**'],
      acceptedCommitsFile: 'docs/agents/accepted-commits.md',
    });
  });

  it('say drift is not set up when the drift file cannot be read, so that no rule runs on a broken file', () => {
    const { configuration } = parseProjectConfiguration({ ...FILES, drift: '# no block\n' });

    expect(driftSettingsOf(configuration)).toEqual({ setUp: false });
  });
});

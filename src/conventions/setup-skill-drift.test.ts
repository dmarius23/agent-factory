import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const skill = readFileSync(
  new URL('../../skills/setup-agent-factory/SKILL.md', import.meta.url),
  'utf8',
);

describe('the skill /setup-agent-factory and the drift file', () => {
  it.each([
    ['writes docs/agents/drift.md', 'docs/agents/drift.md'],
    ['uses the templates of the drift file', 'drift/drift.yaml'],
    ['uses the prose template of the drift file', 'drift/drift.md'],
    ['writes the current head of the default branch as the baseline', 'git rev-parse'],
    ['sets the baseline key', 'drift-since'],
    ['proposes ignored paths for documentation', 'documentation'],
    ['proposes ignored paths for the framework folders', "the framework's own folders"],
    ['proposes ignored paths for build and CI files', 'build and CI files'],
  ])('%s', (_, text) => {
    expect(skill).toContain(text);
  });

  it('counts the drift file among the files a run changes, and the CI workflow among them, at most seven', () => {
    expect(skill).toContain('This run changed seven files at most');
    expect(skill).not.toContain('six files at most');
  });
});

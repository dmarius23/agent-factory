import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const root = new URL('../../', import.meta.url);
const read = (path: string): string => readFileSync(new URL(path, root), 'utf8');
const exists = (path: string): boolean => existsSync(new URL(path, root));

const skill = read('skills/coverage-check/SKILL.md');
const codeSpans = [...skill.matchAll(/`([^`\n]+)`/g)].map((match) => match[1] ?? '');

describe('the skill /coverage-check', () => {
  it('has a name that is its folder and a one-line description in its frontmatter', () => {
    const frontmatter = /^---\n([\s\S]*?)\n---\n/.exec(skill)?.[1] ?? '';

    expect(frontmatter.split('\n').map((line) => line.split(':')[0])).toEqual([
      'name',
      'description',
      'disable-model-invocation',
    ]);
    expect(frontmatter).toContain('name: coverage-check\n');
    expect(frontmatter).toMatch(/\ndescription: ".{20,}"\n/);
  });

  it('is installed like the setup skill, with an agents/openai.yaml of the same shape', () => {
    const yaml = read('skills/coverage-check/agents/openai.yaml');

    expect(yaml).toContain('display_name: "Coverage Check"');
    expect(yaml).toContain('allow_implicit_invocation: false');
    expect(exists('skills/setup-agent-factory/agents/openai.yaml')).toBe(true);
  });

  it.each(codeSpans.filter((span) => /^\/[a-z][a-z-]+$/.test(span)).map((span) => [span.slice(1)]))(
    'names the command /%s, which is a skill of this repository or of the framework',
    (name) => {
      expect(exists(`skills/${name}/SKILL.md`) || exists(`.agents/skills/${name}/SKILL.md`)).toBe(
        true,
      );
    },
  );

  it.each(
    codeSpans
      .filter((span) => /^(docs|skills|samples)\/\S+\.\w+$|^GLOSSARY\.md$/.test(span))
      .map((span) => [span]),
  )('names the file %s, which exists', (path) => {
    expect(exists(path)).toBe(true);
  });

  it.each(codeSpans.filter((span) => /^spec-store\.[a-z-]+$/.test(span)).map((span) => [span]))(
    'names the key %s, which a template of the Project configuration holds',
    (key) => {
      const last = key.split('.')[1];
      const templates = [
        'skills/setup-agent-factory/templates/issue-tracker/legacy-inventory-confluence.yaml',
        'skills/setup-agent-factory/templates/issue-tracker/legacy-inventory-repository-files.yaml',
      ].map(read);

      expect(templates.some((text) => text.includes(`  ${last}:`))).toBe(true);
    },
  );

  it('names at least one command, one file and one key', () => {
    expect(codeSpans).toEqual(expect.arrayContaining(['/setup-agent-factory']));
    expect(codeSpans).toEqual(expect.arrayContaining(['docs/agents/issue-tracker.md']));
    expect(codeSpans).toEqual(expect.arrayContaining(['spec-store.inventory-page']));
  });

  it('shows an example inventory that the parser reads without a problem', async () => {
    const { parseArtifact } = await import('./index.js');
    const example = /```markdown\n([\s\S]*?)```/.exec(skill)?.[1] ?? '';
    const parsed = parseArtifact(example, 'inventory');

    expect(parsed.problems).toEqual([]);
    expect(
      parsed.lines.map((line) => (line.kind === 'inventory-row' ? line.entryPoint : '')),
    ).toEqual(['GET /invoices']);
  });

  it.each(['Question', 'command-line tool', 'check command'])(
    'leaves out %s, which a later Ticket adds',
    (phrase) => {
      expect(skill).not.toContain(phrase);
    },
  );

  it.each(['first run', 'later run', 'part', 'Scanned:', 'Vanished', 'unseen', 'partial'])(
    'holds the later-run and large-codebase wording %s',
    (phrase) => {
      expect(skill).toContain(phrase);
    },
  );
});

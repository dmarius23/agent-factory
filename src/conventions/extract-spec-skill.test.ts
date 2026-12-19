import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildProjectSnapshot, inventProject } from '../core/index.js';
import { parseArtifact } from './index.js';

const root = new URL('../../', import.meta.url);
const read = (path: string): string => readFileSync(new URL(path, root), 'utf8');
const exists = (path: string): boolean => existsSync(new URL(path, root));

const skill = read('skills/extract-spec/SKILL.md');
const codeSpans = [...skill.matchAll(/`([^`\n]+)`/g)].map((match) => match[1] ?? '');
const example = /```spec\n([\s\S]*?)```/.exec(skill)?.[1] ?? '';

describe('the skill /extract-spec', () => {
  it('has a name that is its folder and a one-line description in its frontmatter', () => {
    const frontmatter = /^---\n([\s\S]*?)\n---\n/.exec(skill)?.[1] ?? '';

    expect(frontmatter.split('\n').map((line) => line.split(':')[0])).toEqual([
      'name',
      'description',
      'disable-model-invocation',
    ]);
    expect(frontmatter).toContain('name: extract-spec\n');
    expect(frontmatter).toContain('disable-model-invocation: true');
    expect(frontmatter).toMatch(/\ndescription: ".{20,}"\n/);
  });

  it('has a description that starts with when to use the skill and is at most two sentences', () => {
    const description = /\ndescription: "(.*)"\n/.exec(skill)?.[1] ?? '';

    expect(description).toMatch(/^Use /);
    expect(description.split(/(?<=\.) /)).toHaveLength(2);
  });

  it('is installed like the other skills, with an agents/openai.yaml of the same shape', () => {
    const yaml = read('skills/extract-spec/agents/openai.yaml');

    expect(yaml).toContain('display_name: "Extract Spec"');
    expect(yaml).toContain('allow_implicit_invocation: false');
    expect(exists('skills/coverage-check/agents/openai.yaml')).toBe(true);
    expect(read('README.md')).toContain('--skill extract-spec');
  });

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
        'legacy-inventory-confluence',
        'legacy-inventory-repository-files',
        'spec-store-confluence',
        'spec-store-repository-files',
      ].map((name) => read(`skills/setup-agent-factory/templates/issue-tracker/${name}.yaml`));

      expect(templates.some((text) => text.includes(`  ${last}:`))).toBe(true);
    },
  );

  it('names the Epic status keys that the Jira template holds', () => {
    const jira = read('skills/setup-agent-factory/templates/issue-tracker/tracker-jira.yaml');

    expect(skill).toContain('`epic-statuses`');
    expect(jira).toContain('epic-statuses:');
    expect(jira).toContain('spec-awaiting-approval:');
  });

  it.each([
    'Extracted from',
    'Evidence:',
    'Traces to: legacy:',
    'Area:',
    'never does',
    'may change and add User stories before approving',
    'Never create a Feature',
    'Describe today',
    'exact values',
    'Mermaid',
  ])('holds the wording %s', (phrase) => {
    expect(skill).toContain(phrase);
  });

  it.each([
    'Problem statement',
    'Solution',
    'User stories',
    'Diagrams',
    'Implementation decisions',
    'Testing decisions',
    'Out of scope',
    'Further notes',
  ])('says what goes into the section %s', (section) => {
    expect(skill).toContain(`| ${section} |`);
  });

  it('shows an example Spec that the parser reads without a problem', () => {
    const parsed = parseArtifact(example, 'spec');

    expect(parsed.problems).toEqual([]);
    expect(parsed.lines.map((line) => line.kind)).toEqual(
      expect.arrayContaining(['source', 'evidence', 'traces-to']),
    );
  });

  it('shows an example Spec that the extracted-Spec checks accept, with the commit in its Source line', () => {
    const project = inventProject().feature('payments', { spec: 'written', source: null }).build();
    const [spec] = project.sources.specStore.specs;
    if (spec === undefined) throw new Error('the invented project has no Spec');
    spec.text = example;

    const snapshot = buildProjectSnapshot({ ...project, now: new Date('2026-12-18T09:30:00Z') });

    expect(snapshot.problems).toEqual([]);
    expect(example).toContain('legacy-billing@4f2a9c1 (src/Invoices');
  });
});

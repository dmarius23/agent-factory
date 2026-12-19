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
    const project = inventProject()
      .feature('payments', {
        spec: 'written',
        source: null,
        questions: [{ open: false }, { open: false }, { open: true }],
      })
      .build();
    const [spec] = project.sources.specStore.specs;
    if (spec === undefined) throw new Error('the invented project has no Spec');
    spec.text = example;

    const snapshot = buildProjectSnapshot({ ...project, now: new Date('2026-12-18T09:30:00Z') });

    expect(snapshot.problems).toEqual([]);
    expect(example).toContain('legacy-billing@4f2a9c1 (src/Invoices');
  });
});

describe('the skill /extract-spec where it would have to choose or guess', () => {
  it.each([
    'the code and a document contradict each other',
    'a document describes behaviour the code does not have',
    'the purpose of a rule cannot be worked out',
  ])('raises a Question when %s', (wording) => {
    expect(skill).toContain(wording);
  });

  it.each([
    [
      'numbers a Question as the conventions define',
      'the highest number ever used in the Feature, plus one',
    ],
    ['raises it on the Feature in the Tracker', 'on the Feature in the Tracker'],
    ['says what was found', 'What was found'],
    ['gives the evidence for each version', 'The evidence for each version'],
    ['offers the possible answers', 'The possible answers'],
    ['marks the User story with Open:', '`Open: <Question ID>`'],
    ['writes what the code does until the answer', 'what the code does today'],
    ['writes what the document says when there is no code', 'what the document says'],
    ['quotes the other version in the Question', 'Quote the other version'],
    ['leaves the choice to the person who answers', 'leave the choice to the person who answers'],
    ['lists the Questions raised in the report', '**Questions**'],
  ])('%s', (_behaviour, wording) => {
    expect(skill).toContain(wording);
  });

  it('asks for the short name before it looks the Feature up', () => {
    const explore = skill.slice(skill.indexOf('### 1. Explore'), skill.indexOf('### 2.'));

    expect(explore.indexOf('short name of the Feature')).toBeLessThan(
      explore.indexOf('the Feature record in the Tracker'),
    );
    expect(skill).toContain('it needs the short name of step 1 and nothing from step 2');
  });

  it('says that Needs info is worked out by the tool and never set by the agent', () => {
    expect(skill).toContain('Needs info is worked out by `agent-factory`');
    expect(skill).toContain('You never set it');
  });

  it('keeps the line of a User story that an answer removes', () => {
    expect(skill).toContain('keeps its line as `S<n>: (removed)`');
  });

  it('shows an example Question and an open User story that the parser reads without a problem', () => {
    const question = /```question\n([\s\S]*?)```/.exec(skill)?.[1] ?? '';

    expect(parseArtifact(question, 'question').problems).toEqual([]);
    expect(example).toContain('Open: payments.Q3');
    expect(parseArtifact(example, 'spec').problems).toEqual([]);
  });
});

describe('the skill /extract-spec when a Feature is too big', () => {
  const stop = skill.slice(skill.indexOf('## Stop for size'));

  it.each([
    ['when it cannot read everything in one session', 'within this one session'],
    ['when the inputs cover separate functions', 'clearly covers separate functions'],
    ['before anything is written', '**Write nothing.**'],
    ['with a proposed split', 'Work out a proposed split'],
    ['as a Question on the map', 'Raise one Question on the map'],
    ['on the Epic that is the map', '`wayfinder:map`'],
    ['saying that no Spec was written', 'no Spec was written'],
    [
      'leaving the decision to the people who decide the Features',
      'The person decides the Features',
    ],
  ])('stops %s', (_behaviour, wording) => {
    expect(skill).toContain(wording);
  });

  it('starts the stop in step 3, before the inputs are read in full', () => {
    const step3 = skill.slice(skill.indexOf('### 3. Read'), skill.indexOf('### 4.'));

    expect(step3).toContain('**Stop for size**');
    expect(step3.indexOf('Stop for size')).toBeLessThan(
      step3.indexOf('Otherwise read the inputs in full'),
    );
  });

  it('shows an example Question with a proposed split that the parser reads without a problem', () => {
    const question = /```question\n([\s\S]*?)```/.exec(stop)?.[1] ?? '';

    expect(question).toContain('Proposed split:');
    expect(parseArtifact(question, 'question').problems).toEqual([]);
  });
});

describe('the skill /extract-spec on a Feature that already has a Spec', () => {
  const second = skill.slice(skill.indexOf('## Second run'));

  it('does not stop on a Feature that has a Spec, and goes to the second run', () => {
    expect(skill).not.toContain('stop and say that the Feature already has a Spec');
    expect(skill).toContain('this is a second run');
    expect(second.startsWith('## Second run')).toBe(true);
  });

  it.each([
    ['rewrites the answered User stories to the answer', 'Rewrite it to the answer'],
    ['replaces Open: with Decided by:', 'with `Decided by: <Question ID>`'],
    [
      'changes only the User stories that have to change',
      'Change each answered User story and nothing else',
    ],
    ['keeps every number', 'each User story keeps its number'],
    ['never reuses a number', 'a number that was used is never used again'],
    ['gives a new User story the next number', 'the highest number ever used in the Spec plus one'],
    ['leaves a waiting User story as it is', 'a waiting User story'],
    [
      'sends an approved Spec back to Spec awaiting approval',
      'An edit to an approved Spec sends the Feature back to Spec awaiting approval, as for any Spec',
    ],
    ['never approves', 'never approve it'],
    ['runs the check command', '`agent-factory check`'],
  ])('%s', (_behaviour, wording) => {
    expect(second).toContain(wording);
  });

  it('shows a User story with Decided by: that the parser and the checks read without a problem', () => {
    const decided = example.replace('Open: payments.Q3', 'Decided by: payments.Q3');
    const project = inventProject()
      .feature('payments', {
        spec: 'written',
        source: null,
        questions: [{ open: false }, { open: false }, { open: false }],
      })
      .build();
    const [spec] = project.sources.specStore.specs;
    if (spec === undefined) throw new Error('the invented project has no Spec');
    spec.text = decided;

    const snapshot = buildProjectSnapshot({ ...project, now: new Date('2026-12-18T09:30:00Z') });

    expect(decided).not.toContain('Open:');
    expect(parseArtifact(decided, 'spec').problems).toEqual([]);
    expect(snapshot.problems).toEqual([]);
  });
});

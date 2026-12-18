import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseArtifact, parseProjectConfiguration } from './index.js';
import type { ArtifactKind, ArtifactLine } from './index.js';

/** The templates that `/setup-agent-factory` ships. They are read here as the skill reads them. */
const TEMPLATES = new URL('../../skills/setup-agent-factory/templates/', import.meta.url);

function template(path: string): string {
  return readFileSync(new URL(path, TEMPLATES), 'utf8');
}

/** A file of `docs/agents/`, put together the way the skill does it: the block, then the prose. */
function withBlock(keys: readonly string[], prose: readonly string[] = []): string {
  return ['---\n', ...keys, '---\n', ...prose.map((part) => `\n${part}`)].join('');
}

const TRACKERS = ['jira', 'github-issues', 'local-markdown'] as const;
const SPEC_STORES = ['confluence', 'repository-files'] as const;
const PAIRS = TRACKERS.flatMap((tracker) =>
  SPEC_STORES.map((specStore) => ({ tracker, specStore })),
);

function agentFactoryFile(tracker: string, specStore: string): string {
  return withBlock(
    [template('agent-factory/people.yaml')],
    [
      template('agent-factory/conventions.md'),
      template(`agent-factory/tracker-${tracker}.md`),
      template(`agent-factory/spec-store-${specStore}.md`),
    ],
  );
}

describe('the templates of the Project configuration, with their example values', () => {
  it.each(PAIRS)(
    'give a Project configuration without problems for $tracker with $specStore',
    ({ tracker, specStore }) => {
      const parsed = parseProjectConfiguration({
        issueTracker: withBlock(
          [
            template(`issue-tracker/tracker-${tracker}.yaml`),
            template(`issue-tracker/spec-store-${specStore}.yaml`),
            template('issue-tracker/code-github.yaml'),
          ],
          ['# Issue tracker\n'],
        ),
        triageLabels: withBlock(
          [template('triage-labels/ticket-statuses.yaml')],
          ['# Triage Labels\n'],
        ),
        agentFactory: agentFactoryFile(tracker, specStore),
      });

      expect(parsed.problems).toEqual([]);
      expect(Object.keys(parsed.configuration)).toEqual([
        'tracker',
        'specStore',
        'code',
        'ticketStatusNames',
        'specApprovers',
        'breakdownApprovers',
        'ticketMovers',
      ]);
      expect(parsed.configuration.tracker?.kind).toBe(tracker);
      expect(parsed.configuration.specStore?.kind).toBe(specStore);
    },
  );
});

const PARTS_OF_THE_DOCUMENT = readdirSync(new URL('agent-factory/', TEMPLATES)).filter((name) =>
  name.endsWith('.md'),
);

const ARTIFACT_KINDS: readonly string[] = [
  'feature-record',
  'spec',
  'ticket',
  'question',
  'requirements-list',
  'commit-message',
  'branch-name',
  'pull-request-title',
] satisfies ArtifactKind[];

/** The examples of whole artifacts in a part: the fenced blocks that are labelled with a kind of artifact. */
function exampleArtifacts(part: string): { kind: ArtifactKind; text: string }[] {
  return [...template(`agent-factory/${part}`).matchAll(/^```([a-z-]+)\n([\s\S]*?)^```$/gm)]
    .filter(([, label]) => ARTIFACT_KINDS.includes(label ?? ''))
    .map(([, label, text]) => ({ kind: label as ArtifactKind, text: text ?? '' }));
}

/** The examples inside the sentences and tables of a part: its code spans, without the forms such as `<short name>.T<n>`. */
function exampleSpans(part: string): string[] {
  const prose = template(`agent-factory/${part}`).replace(/^```[\s\S]*?^```$/gm, '');
  return [...prose.matchAll(/`([^`\n]+)`/g)]
    .map(([, span]) => span ?? '')
    .filter((span) => !span.includes('<'));
}

function targetsOf(lines: readonly ArtifactLine[]): number {
  return lines.reduce((count, line) => count + line.targets.length, 0);
}

describe('the conventions document', () => {
  it('has a part that is the same for all, one per Tracker and one per Spec store', () => {
    expect(PARTS_OF_THE_DOCUMENT).toEqual([
      'conventions.md',
      'spec-store-confluence.md',
      'spec-store-repository-files.md',
      'tracker-github-issues.md',
      'tracker-jira.md',
      'tracker-local-markdown.md',
    ]);
  });

  it.each([
    { part: 'conventions.md', kinds: ['commit-message', 'branch-name', 'pull-request-title'] },
    { part: 'tracker-jira.md', kinds: ['feature-record', 'ticket', 'question'] },
    { part: 'tracker-github-issues.md', kinds: ['feature-record', 'ticket', 'question'] },
    { part: 'tracker-local-markdown.md', kinds: ['feature-record', 'ticket', 'question'] },
    { part: 'spec-store-confluence.md', kinds: ['spec', 'requirements-list'] },
    { part: 'spec-store-repository-files.md', kinds: ['spec', 'requirements-list'] },
  ])('shows in $part an example of each artifact written there', ({ part, kinds }) => {
    expect(exampleArtifacts(part).map((example) => example.kind)).toEqual(kinds);
  });

  it.each(PARTS_OF_THE_DOCUMENT)(
    'holds in %s only example artifacts that parse without problems',
    (part) => {
      const problems = exampleArtifacts(part).flatMap(
        ({ kind, text }) => parseArtifact(text, kind).problems,
      );

      expect(problems).toEqual([]);
    },
  );

  it.each(PARTS_OF_THE_DOCUMENT)(
    'holds in %s only example artifacts in which an ID is found',
    (part) => {
      const withoutId = exampleArtifacts(part).filter(
        ({ kind, text }) => parseArtifact(text, kind).ids.length === 0,
      );

      expect(withoutId).toEqual([]);
    },
  );

  it.each(PARTS_OF_THE_DOCUMENT)(
    'holds in %s only example lines that parse without problems',
    (part) => {
      // A key alone, such as `Feature:`, names the line and is no example of it.
      const lines = exampleSpans(part).filter((span) =>
        /^(Feature|Traces to|Depends on): ./.test(span),
      );

      const read = lines.map((line) => {
        if (line.startsWith('Feature:')) {
          const { ids, problems } = parseArtifact(line, 'feature-record');
          return { line, found: ids.length, problems };
        }
        if (line.startsWith('Depends on:')) {
          const { lines: found, problems } = parseArtifact(
            `Feature: shop\n${line}`,
            'feature-record',
          );
          return { line, found: targetsOf(found), problems };
        }
        const onATicket = parseArtifact(`shop.T1\n\n${line}`, 'ticket');
        const underAUserStory = parseArtifact(`S1: As a customer, I want to pay.\n${line}`, 'spec');
        const { lines: found, problems } =
          onATicket.problems.length === 0 ? onATicket : underAUserStory;
        return { line, found: targetsOf(found), problems };
      });

      expect(read.filter(({ found, problems }) => found === 0 || problems.length > 0)).toEqual([]);
    },
  );

  it.each(PARTS_OF_THE_DOCUMENT)(
    'holds in %s no example that the parser reports when it is cited',
    (part) => {
      const reported = exampleSpans(part).filter(
        (span) => parseArtifact(`Start ${span} as agreed`, 'commit-message').problems.length > 0,
      );

      expect(reported).toEqual([]);
    },
  );
});

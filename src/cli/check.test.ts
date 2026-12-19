import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createSourceRegistry, inventProject, sampleProject } from '../index.js';
import type { InventedProject } from '../index.js';
import { run } from './run.js';

/** Runs `agent-factory check <args>` and keeps what it prints. */
function check(args: string[], environment: Parameters<typeof run>[2] = {}) {
  const printed: string[] = [];
  const errors: string[] = [];
  const exitCode = run(
    ['check', ...args],
    { print: (line) => printed.push(line), printError: (line) => errors.push(line) },
    environment,
  );
  return { exitCode, printed, errors };
}

/** The sample project with a Feature that depends on a Feature that nobody has. */
function brokenSample(): InventedProject {
  return inventProject()
    .feature('payments', { spec: 'approved' })
    .feature('returns', { dependsOn: ['refunds@spec-approved'] })
    .build();
}

/** A project with a warning and no error: its Spec was approved by somebody who is not on the list. */
function warnedSample(): InventedProject {
  return inventProject()
    .feature('payments', {
      spec: 'approved',
      specApprovedBy: { name: 'Dan Ilie', account: '712020:ffff' },
    })
    .build();
}

describe('agent-factory check on the sample project', () => {
  it('prints that there is no problem and exits with 0', () => {
    const { exitCode, printed, errors } = check(['--sample'], { sample: sampleProject() });

    expect(exitCode).toBe(0);
    expect(errors).toEqual([]);
    expect(printed).toEqual([
      'Sample project: invented data that ships with agent-factory.',
      'No problems.',
    ]);
  });
});

describe('agent-factory check on a broken variant of the sample project', () => {
  it('prints the problem with its severity, artifact, message and link, and exits with 1', () => {
    const { exitCode, printed } = check(['--sample'], { sample: brokenSample() });

    expect(exitCode).toBe(1);
    expect(printed).toEqual([
      'Sample project: invented data that ships with agent-factory.',
      expect.stringMatching(
        /^error: returns: .*refunds.* \(https:\/\/example\.atlassian\.net\/browse\/SHOP-2\)$/,
      ),
      '1 error, 0 warnings.',
    ]);
  });

  it('prints the problems as one JSON document with --json, and exits with 1', () => {
    const { exitCode, printed } = check(['--sample', '--json'], { sample: brokenSample() });

    expect(exitCode).toBe(1);
    expect(printed).toHaveLength(1);
    const document = JSON.parse(printed[0] ?? '');
    expect(document).toMatchObject({
      errors: 1,
      warnings: 0,
      problems: [
        {
          severity: 'error',
          artifact: 'returns',
          link: 'https://example.atlassian.net/browse/SHOP-2',
        },
      ],
    });
  });
});

describe('agent-factory check with warnings only', () => {
  it('prints the warning and exits with 0', () => {
    const { exitCode, printed } = check(['--sample'], { sample: warnedSample() });

    expect(exitCode).toBe(0);
    expect(printed).toEqual([
      'Sample project: invented data that ships with agent-factory.',
      expect.stringMatching(/^warning: payments: Dan Ilie approved the Spec of "payments" /),
      '0 errors, 1 warning.',
    ]);
  });
});

describe('agent-factory check on Specs with a problem in their Source line', () => {
  it.each([
    { source: null, code: 'no Source line' },
    { source: 'Imported from the old wiki', code: 'a Source line that starts with neither word' },
    { source: 'Extracted', code: 'an extracted Source line that names nothing' },
  ])('lists a warning for $code, and exits with 0', ({ source }) => {
    const project = inventProject()
      .feature('billing', {
        spec: 'written',
        source,
        userStories: [{ evidence: 'src/Invoices/Numbering.cs' }],
      })
      .build();

    const { exitCode, printed } = check(['--sample'], { sample: project });

    expect(exitCode).toBe(0);
    expect(printed).toEqual([
      'Sample project: invented data that ships with agent-factory.',
      expect.stringMatching(
        /^warning: .*Source.* \(https:\/\/example\.atlassian\.net\/wiki\/spaces\/SHOPDOCS\/pages\/2001\)$/,
      ),
      '0 errors, 1 warning.',
    ]);
  });
});

describe('agent-factory check on an extracted Spec whose User stories name Questions', () => {
  it('lists the warning and the error of the User stories, errors first, and exits with 1', () => {
    const project = inventProject()
      .feature('billing', {
        spec: 'written',
        source: 'Extracted from legacy-billing@4f2a9c1 (src/Invoices)',
        userStories: [{}, { evidence: 'src/Jobs', open: 'billing.Q7' }],
        questions: [{ open: false }],
      })
      .build();

    const { exitCode, printed } = check(['--sample'], { sample: project });

    expect(exitCode).toBe(1);
    expect(printed).toEqual([
      'Sample project: invented data that ships with agent-factory.',
      expect.stringMatching(
        /^error: billing\/S2: .*billing\.Q7.* \(https:\/\/example\.atlassian\.net\/wiki\/spaces\/SHOPDOCS\/pages\/2001\)$/,
      ),
      expect.stringMatching(
        /^warning: billing\/S1: .*Evidence.* \(https:\/\/example\.atlassian\.net\/wiki\/spaces\/SHOPDOCS\/pages\/2001\)$/,
      ),
      '1 error, 1 warning.',
    ]);
  });
});

describe('agent-factory check with errors and warnings', () => {
  it('prints the errors before the warnings', () => {
    const project = inventProject()
      .feature('payments', {
        spec: 'approved',
        specApprovedBy: { name: 'Dan Ilie', account: '712020:ffff' },
      })
      .feature('returns', { dependsOn: ['refunds@spec-approved'] })
      .build();

    const { exitCode, printed } = check(['--sample'], { sample: project });

    expect(exitCode).toBe(1);
    expect(printed).toEqual([
      'Sample project: invented data that ships with agent-factory.',
      expect.stringMatching(/^error: returns: /),
      expect.stringMatching(/^warning: payments: /),
      '1 error, 1 warning.',
    ]);
  });
});

describe('agent-factory check on a project with a Project configuration', () => {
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

  function registry() {
    const { unreadable: _unreadable, ...facts } = inventProject()
      .feature('payments', { spec: 'approved' })
      .build().sources;
    const sources = createSourceRegistry();
    sources.register('tracker', 'jira', () => ({ facts: { tracker: facts.tracker } }));
    sources.register('spec-store', 'confluence', () => ({ facts: { specStore: facts.specStore } }));
    sources.register('code', 'github', () => ({ facts: { code: facts.code } }));
    return sources;
  }

  it('lists a warning of the Project configuration with the file it is in, and exits with 0', () => {
    const files: Record<string, string> = {
      ...FILES,
      'docs/agents/agent-factory.md': (FILES['docs/agents/agent-factory.md'] ?? '').replace(
        '---\n',
        '---\ncolour: red\n',
      ),
    };

    const { exitCode, printed } = check([], {
      readFile: (path) => files[path],
      sources: registry(),
    });

    expect(exitCode).toBe(0);
    expect(printed).toEqual([
      expect.stringMatching(
        /^warning: docs\/agents\/agent-factory\.md: The key "colour" in docs\/agents\/agent-factory.md is not known/,
      ),
      '0 errors, 1 warning.',
      '',
      'Drift is not set up: the project has no docs/agents/drift.md. Run /setup-agent-factory to write it.',
    ]);
  });

  it('reports nothing for a project without the drift file: drift is not set up', () => {
    const { exitCode, printed } = check([], {
      readFile: (path) => FILES[path],
      sources: registry(),
    });

    expect(exitCode).toBe(0);
    expect(printed).toEqual([
      'No problems.',
      '',
      'Drift is not set up: the project has no docs/agents/drift.md. Run /setup-agent-factory to write it.',
    ]);
  });

  it('lists an error of the drift file with the file it is in, and exits with 1', () => {
    const files: Record<string, string> = {
      ...FILES,
      'docs/agents/drift.md': '---\nexempt-types:\n  - chore\n---\n',
    };

    const { exitCode, printed } = check([], {
      readFile: (path) => files[path],
      sources: registry(),
    });

    expect(exitCode).toBe(1);
    expect(printed).toEqual([
      expect.stringMatching(/^error: docs\/agents\/drift\.md: The key "drift-since" is missing/),
      '1 error, 0 warnings.',
    ]);
  });

  it('lists an error of the Project configuration and exits with 1', () => {
    const files: Record<string, string> = {
      ...FILES,
      'docs/agents/issue-tracker.md': (FILES['docs/agents/issue-tracker.md'] ?? '').replace(
        '  project: SHOP\n',
        '',
      ),
    };

    const { exitCode, printed } = check([], {
      readFile: (path) => files[path],
      sources: registry(),
    });

    expect(exitCode).toBe(1);
    expect(printed).toEqual([
      expect.stringMatching(
        /^error: docs\/agents\/issue-tracker\.md: The key "tracker\.project" is missing/,
      ),
      '1 error, 0 warnings.',
    ]);
  });
});

describe('agent-factory check when the tool cannot run', () => {
  it('says there is no Project configuration and exits with 2', () => {
    const { exitCode, printed, errors } = check([], { readFile: () => undefined });

    expect(exitCode).toBe(2);
    expect(printed).toEqual([]);
    expect(errors[0]).toMatch(/^There is no Project configuration here/);
  });

  it('refuses a Feature name, which only status takes, and exits with 2', () => {
    const { exitCode, errors } = check(['payments', '--sample']);

    expect(exitCode).toBe(2);
    expect(errors[0]).toBe('"check" lists the problems of the whole project and takes no name.');
  });
});

describe('agent-factory check on a valid Project configuration whose stores have no source', () => {
  /** The files of this repository's own Project configuration. */
  function ownFile(path: string): string | undefined {
    try {
      return readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
    } catch {
      return undefined;
    }
  }

  it('says the Project configuration is valid, names each store without a source, and exits with 2', () => {
    const { exitCode, printed, errors } = check([], { readFile: ownFile });

    expect(exitCode).toBe(2);
    expect(errors).toEqual([]);
    expect(printed).toEqual([
      'The Project configuration is valid.',
      'This version of agent-factory has no source for:',
      '  the Tracker "jira"',
      '  the Spec store "confluence"',
      '  the code "github"',
    ]);
  });

  it('lists the warnings of the Project configuration before the stores without a source', () => {
    const { exitCode, printed } = check([], {
      readFile: (path) =>
        path === 'docs/agents/agent-factory.md'
          ? (ownFile(path) ?? '').replace('---\n', '---\ncolour: red\n')
          : ownFile(path),
    });

    expect(exitCode).toBe(2);
    expect(printed.slice(0, 2)).toEqual([
      expect.stringMatching(/^warning: docs\/agents\/agent-factory\.md: The key "colour"/),
      'The Project configuration is valid.',
    ]);
  });

  it('holds the problems and the stores without a source in the JSON', () => {
    const { exitCode, printed } = check(['--json'], { readFile: ownFile });

    expect(exitCode).toBe(2);
    expect(JSON.parse(printed.join('\n'))).toEqual({
      errors: 0,
      warnings: 0,
      problems: [],
      missingSources: [
        { store: 'tracker', kind: 'jira' },
        { store: 'spec-store', kind: 'confluence' },
        { store: 'code', kind: 'github' },
      ],
    });
  });
});

describe('agent-factory check on an invalid Project configuration whose stores have no source', () => {
  it('lists the error with its file and key and exits with 1', () => {
    const { exitCode, printed } = check([], {
      readFile: (path) => {
        if (path === 'docs/agents/drift.md') return undefined;
        const text = readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
        return path === 'docs/agents/issue-tracker.md'
          ? text.replace(/^ {2}project: .*\n/m, '')
          : text;
      },
    });

    expect(exitCode).toBe(1);
    expect(printed).toEqual([
      expect.stringMatching(
        /^error: docs\/agents\/issue-tracker\.md: The key "tracker\.project" is missing/,
      ),
      '1 error, 0 warnings.',
    ]);
  });
});

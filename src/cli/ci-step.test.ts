import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { inventProject } from '../core/index.js';
import { createCodeSource } from '../stores/index.js';
import { gitIn } from './local-machine.js';
import { runAsync } from './run-async.js';
import { createSourceRegistry } from './source-registry.js';

/** The workflow that `/setup-agent-factory` offers, and what it tells the developer about it. */
const TEMPLATE = new URL(
  '../../skills/setup-agent-factory/templates/ci/agent-factory-drift.yml',
  import.meta.url,
);

interface Step {
  name?: string;
  run?: string;
  uses?: string;
  env?: Record<string, string>;
}
interface Workflow {
  on: Record<string, unknown>;
  permissions: Record<string, string>;
  jobs: Record<string, { 'continue-on-error'?: boolean; steps: Step[] }>;
}

const workflow = parse(readFileSync(TEMPLATE, 'utf8')) as Workflow;
const steps = Object.values(workflow.jobs).flatMap((job) => job.steps);

function scriptOf(name: string): string {
  const script = steps.find((step) => step.name === name)?.run;
  if (script === undefined) throw new Error(`The workflow has no step "${name}".`);
  return script;
}

/** A folder, with a git repository in it when asked. Every commit is by Ana Pop on a fixed day. */
function repository() {
  const folder = mkdtempSync(join(tmpdir(), 'ci-step-'));
  let day = 1;
  const git = (...args: string[]): string =>
    execFileSync('git', args, {
      cwd: folder,
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: 'Ana Pop',
        GIT_AUTHOR_EMAIL: 'ana@example.com',
        GIT_COMMITTER_NAME: 'Ana Pop',
        GIT_COMMITTER_EMAIL: 'ana@example.com',
        GIT_AUTHOR_DATE: `2026-12-0${day}T09:00:00Z`,
        GIT_COMMITTER_DATE: `2026-12-0${day}T09:00:00Z`,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
      .toString()
      .trim();
  git('init', '--quiet', '--initial-branch=main');
  return {
    folder,
    git,
    commit(message: string, files: Record<string, string>): string {
      day += 1;
      for (const [file, text] of Object.entries(files)) {
        mkdirSync(dirname(join(folder, file)), { recursive: true });
        writeFileSync(join(folder, file), text);
      }
      git('add', '-A');
      git('commit', '--quiet', '-m', message);
      return git('rev-parse', 'HEAD');
    },
  };
}

/** Runs a step of the workflow with bash, as GitHub does, in the folder, with the given variables. */
function runStep(name: string, folder: string, env: Record<string, string>, path?: string) {
  const result = spawnSync('bash', ['-e', '-o', 'pipefail', '-c', scriptOf(name)], {
    cwd: folder,
    env: { PATH: path ?? process.env.PATH ?? '', HOME: folder, ...env },
    encoding: 'utf8',
  });
  return { exitCode: result.status, output: result.stdout.split('\n').filter((l) => l !== '') };
}

/** A folder with an `npx` that prints what it is told to and exits as it is told to. */
function fakeNpx(output: string, exitCode: number): string {
  const bin = mkdtempSync(join(tmpdir(), 'fake-npx-'));
  writeFileSync(join(bin, 'npx'), `#!/bin/sh\ncat <<'END'\n${output}\nEND\nexit ${exitCode}\n`);
  chmodSync(join(bin, 'npx'), 0o755);
  return `${bin}:${process.env.PATH ?? ''}`;
}

describe('the workflow that runs the drift check on pull requests', () => {
  it('runs on each pull request and reads the repository and nothing else', () => {
    expect(Object.keys(workflow.on)).toEqual(['pull_request']);
    expect(workflow.permissions).toEqual({ contents: 'read', 'pull-requests': 'read' });
  });

  it('hands the tool read-only access: the token of the run for GitHub, and two CI secrets for Atlassian', () => {
    const env = steps.find((step) => step.name === 'Check drift')?.env;

    expect(env).toEqual(
      expect.objectContaining({
        GH_TOKEN: '${{ secrets.GITHUB_TOKEN }}',
        ATLASSIAN_EMAIL: '${{ secrets.ATLASSIAN_EMAIL }}',
        ATLASSIAN_API_TOKEN: '${{ secrets.ATLASSIAN_API_TOKEN }}',
      }),
    );
  });

  it('cannot fail the build: the job passes even when a step breaks', () => {
    expect(Object.values(workflow.jobs).map((job) => job['continue-on-error'])).toEqual([true]);
  });
});

describe('the step "Find the start of the pull request"', () => {
  function startOf(base: string, head: string, repo: ReturnType<typeof repository>): string {
    const githubEnv = join(repo.folder, '.github-env');
    runStep('Find the start of the pull request', repo.folder, {
      BASE_SHA: base,
      HEAD_SHA: head,
      GITHUB_ENV: githubEnv,
    });
    return readFileSync(githubEnv, 'utf8').trim();
  }

  function history(driftFile: string | undefined) {
    const repo = repository();
    const old = repo.commit('feat: old', { 'src/a.ts': '1\n' });
    const baseline = repo.commit('feat: baseline', { 'src/a.ts': '2\n' });
    const base = repo.commit('feat: newer', {
      'src/a.ts': '3\n',
      ...(driftFile === undefined
        ? {}
        : { 'docs/agents/drift.md': driftFile.replace('BASELINE', baseline) }),
    });
    repo.git('checkout', '--quiet', '-b', 'pr');
    const head = repo.commit('fix: pr', { 'src/b.ts': '1\n' });
    return { repo, old, baseline, base, head };
  }

  it('is the commit where the pull request left the default branch, when it is after the baseline', () => {
    const { repo, base, head } = history('---\ndrift-since: BASELINE\n---\n');

    expect(startOf(base, head, repo)).toBe(`FROM=${base}`);
  });

  it('is the baseline, when the pull request left the default branch at or before it', () => {
    const { repo, old, baseline, head } = history('---\ndrift-since: BASELINE\n---\n');

    expect(startOf(old, head, repo)).toBe(`FROM=${baseline}`);
  });

  it('is the commit where the pull request left the default branch, when the project has no drift file', () => {
    const { repo, old, head } = history(undefined);

    expect(startOf(old, head, repo)).toBe(`FROM=${old}`);
  });
});

describe('the step "Check drift"', () => {
  const env = { FROM: 'aaa1111', HEAD_SHA: 'bbb2222' };

  it.each([
    {
      when: 'the tool lists warnings',
      output: [
        'warning: payments: commit 2f00d00 "Fix rounding" touches src/payments/pay.ts and cites no Ticket of payments.',
        '0 errors, 1 warning.',
      ].join('\n'),
      exitCode: 0,
      annotations: [
        '::warning title=Drift::payments: commit 2f00d00 "Fix rounding" touches src/payments/pay.ts and cites no Ticket of payments.',
      ],
    },
    {
      when: 'the tool finds an error in the Project configuration',
      output: 'error: docs/agents/drift.md: The block has no drift-since.\n1 error, 0 warnings.',
      exitCode: 1,
      annotations: ['::warning title=Drift::docs/agents/drift.md: The block has no drift-since.'],
    },
    {
      when: 'the tool could not run, for lack of a credential',
      output: 'Error: No Atlassian credential: ATLASSIAN_EMAIL is not set.',
      exitCode: 2,
      annotations: [
        '::warning title=Drift could not be checked::Drift could not be checked: Error: No Atlassian credential: ATLASSIAN_EMAIL is not set. Add the CI secrets that docs/agents/drift.md names, so that the step can read the Tracker and the Spec store.',
      ],
    },
    {
      when: 'a store could not be read, though the tool ran',
      output: 'No problems.\nThe Tracker could not be read: no credential.',
      exitCode: 0,
      annotations: [
        '::warning title=Drift could not be checked::Drift could not be checked: The Tracker could not be read: no credential. Add the CI secrets that docs/agents/drift.md names, so that the step can read the Tracker and the Spec store.',
      ],
    },
    { when: 'there is nothing to report', output: 'No problems.', exitCode: 0, annotations: [] },
  ])(
    'puts a warning on the pull request and passes when $when',
    ({ output, exitCode, annotations }) => {
      const result = runStep('Check drift', process.cwd(), env, fakeNpx(output, exitCode));

      expect(result.exitCode).toBe(0);
      expect(result.output.filter((line) => line.startsWith('::'))).toEqual(annotations);
    },
  );
});

describe('the step "Warn about edited Specs"', () => {
  const SPEC_STORES = {
    'repository-files': '  kind: repository-files\n  folder: docs/specs\n',
    confluence:
      '  kind: confluence\n  site: example.atlassian.net\n  space: SHOP\n  parent-page: 1001\n',
  };

  function project(specStore: keyof typeof SPEC_STORES) {
    const repo = repository();
    repo.commit('chore: set up', {
      'docs/agents/issue-tracker.md': `---\ntracker:\n  kind: local-markdown\n  folder: .scratch\nspec-store:\n${SPEC_STORES[specStore]}---\n`,
      'docs/specs/payments.md': 'Feature: payments\n',
      'docs/specs/checkout.md': 'Feature: checkout\n',
      'src/pay.ts': 'export {};\n',
    });
    const base = repo.git('rev-parse', 'HEAD');
    return { repo, base };
  }

  it('warns on each Spec file that the pull request edits, with the file, and passes', () => {
    const { repo, base } = project('repository-files');
    const head = repo.commit('docs: reword', {
      'docs/specs/payments.md': 'Feature: payments\nChanged.\n',
      'src/pay.ts': 'export const a = 1;\n',
    });

    const result = runStep('Warn about edited Specs', repo.folder, { FROM: base, HEAD_SHA: head });

    expect(result.exitCode).toBe(0);
    expect(result.output).toEqual([
      '::warning file=docs/specs/payments.md,title=Spec edited::This pull request edits a Spec. If the Spec is approved, its Feature goes back to Spec awaiting approval and needs a new approval.',
    ]);
  });

  it('says nothing when the pull request edits no Spec', () => {
    const { repo, base } = project('repository-files');
    const head = repo.commit('fix: pay', { 'src/pay.ts': 'export const a = 1;\n' });

    expect(runStep('Warn about edited Specs', repo.folder, { FROM: base, HEAD_SHA: head })).toEqual(
      {
        exitCode: 0,
        output: [],
      },
    );
  });

  it('says nothing when the Specs are in Confluence, which is not a file of the repository', () => {
    const { repo, base } = project('confluence');
    const head = repo.commit('docs: reword', { 'docs/specs/payments.md': 'Changed.\n' });

    expect(runStep('Warn about edited Specs', repo.folder, { FROM: base, HEAD_SHA: head })).toEqual(
      {
        exitCode: 0,
        output: [],
      },
    );
  });
});

describe('the drift step on a small repository, with a range of commits', () => {
  it('warns about the commit of the pull request that touches the Area without a Ticket, and exits with 0', async () => {
    const repo = repository();
    const setUp = repo.commit('chore: set up the shop', {
      'README.md': 'Shop\n',
      'src/payments/pay.ts': 'export {};\n',
    });
    repo.git('checkout', '--quiet', '-b', 'ana/fix-rounding');
    const fix = repo.commit('fix: round the amounts', {
      'src/payments/pay.ts': 'export const a = 1;\n',
    });
    // What the step "Prepare the clone" does before the tool runs.
    runStep('Prepare the clone', repo.folder, { DEFAULT_BRANCH: 'main', HEAD_SHA: fix });
    expect(repo.git('rev-parse', 'refs/remotes/origin/main')).toBe(fix);

    const invented = inventProject()
      .feature('payments', { spec: 'approved', area: 'src/payments/**', tickets: [{}] })
      .build();
    const sources = createSourceRegistry();
    sources.register('tracker', 'jira', () => ({ facts: { tracker: invented.sources.tracker } }));
    sources.register('spec-store', 'repository-files', () => ({
      facts: { specStore: invented.sources.specStore, approvals: invented.sources.approvals },
    }));
    sources.registerAsync(
      'code',
      'github',
      createCodeSource({
        fetch: async () => ({ status: 200, json: async () => [] }),
        environment: { GH_TOKEN: 'tok-1' },
        git: gitIn(repo.folder),
        loginToken: async () => undefined,
      }),
    );
    const files: Record<string, string> = {
      'docs/agents/issue-tracker.md': `---
tracker:
  kind: jira
  site: example.atlassian.net
  project: SHOP
spec-store:
  kind: repository-files
  folder: docs/specs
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
    tracker-account: ana-pop
breakdown-approvers:
  - name: Ana Pop
    tracker-account: ana-pop
ticket-movers:
  - name: Ana Pop
    tracker-account: ana-pop
---
`,
      'docs/agents/drift.md': `---\ndrift-since: ${setUp}\n---\n`,
    };
    const printed: string[] = [];
    const errors: string[] = [];

    const exitCode = await runAsync(
      ['check', `--range=${setUp}..${fix}`],
      { print: (line) => printed.push(line), printError: (line) => errors.push(line) },
      { readFile: (path) => files[path], sources },
    );

    expect([exitCode, errors]).toEqual([0, []]);
    expect(printed.join('\n')).toContain(
      `warning: payments: commit ${fix} "fix: round the amounts" by Ana Pop on 2026-12-03 touches src/payments/pay.ts and cites no Ticket of payments.`,
    );
  });
});

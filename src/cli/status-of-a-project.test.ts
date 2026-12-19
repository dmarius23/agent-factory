import { describe, expect, it } from 'vitest';
import { createSourceRegistry, inventProject } from '../index.js';
import type { Sources } from '../index.js';
import { run } from './run.js';

const ISSUE_TRACKER = `---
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

# Issue tracker
`;
const TRIAGE_LABELS = `---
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

# Triage Labels
`;
const AGENT_FACTORY = `---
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

# Agent factory
`;

type Files = Record<string, string>;
const ALL_FILES: Files = {
  'docs/agents/issue-tracker.md': ISSUE_TRACKER,
  'docs/agents/triage-labels.md': TRIAGE_LABELS,
  'docs/agents/agent-factory.md': AGENT_FACTORY,
};

/** The facts of an invented project with one Feature, `payments`, whose Spec is not written. */
function factsOfPayments(): Omit<Sources, 'unreadable'> {
  const { unreadable: _unreadable, ...facts } = inventProject().feature('payments').build().sources;
  return facts;
}

function registryWithEverySource() {
  const registry = createSourceRegistry();
  const facts = factsOfPayments();
  registry.register('tracker', 'jira', () => ({ facts: { tracker: facts.tracker } }));
  registry.register('spec-store', 'confluence', () => ({ facts: { specStore: facts.specStore } }));
  registry.register('code', 'github', () => ({ facts: { code: facts.code } }));
  return registry;
}

function agentFactory(
  args: string[],
  environment: { files?: Files; sources?: ReturnType<typeof createSourceRegistry> } = {},
) {
  const printed: string[] = [];
  const errors: string[] = [];
  const files = environment.files ?? ALL_FILES;
  const exitCode = run(
    args,
    { print: (line) => printed.push(line), printError: (line) => errors.push(line) },
    {
      readFile: (path) => files[path],
      sources: environment.sources ?? createSourceRegistry(),
    },
  );
  return { exitCode, printed, errors };
}

describe('agent-factory status in a project without Project configuration', () => {
  it('names the files that are missing and what to do, and exits with 2', () => {
    const { exitCode, printed, errors } = agentFactory(['status'], {
      files: { 'docs/agents/triage-labels.md': TRIAGE_LABELS },
    });

    expect(exitCode).toBe(2);
    expect(printed).toEqual([]);
    expect(errors).toEqual([
      'There is no Project configuration here: docs/agents/issue-tracker.md and docs/agents/agent-factory.md are missing.',
      'Run /setup-agent-factory in the repository to write it, or try the tool on the sample project: agent-factory status --sample',
    ]);
  });
});

describe('agent-factory status with a Project configuration that has problems', () => {
  it('prints each error with how to fix it, and exits with 2', () => {
    const { exitCode, printed, errors } = agentFactory(['status'], {
      files: {
        ...ALL_FILES,
        'docs/agents/issue-tracker.md': ISSUE_TRACKER.replace('  project: SHOP\n', ''),
      },
    });

    expect(exitCode).toBe(2);
    expect(printed).toEqual([]);
    expect(errors).toEqual([
      'Error: The key "tracker.project" is missing in docs/agents/issue-tracker.md. Add it with the key of the Jira project, such as "SHOP".',
      'Fix the Project configuration and run the tool again.',
    ]);
  });

  it('does not print the value of a key that looks like a password or a token', () => {
    const { exitCode, printed, errors } = agentFactory(['status'], {
      files: {
        ...ALL_FILES,
        'docs/agents/issue-tracker.md': ISSUE_TRACKER.replace(
          '  project: SHOP\n',
          '  project: SHOP\n  api-token: hunter2-s3cret\n',
        ),
      },
      sources: registryWithEverySource(),
    });

    expect(exitCode).toBe(2);
    expect([...printed, ...errors].join('\n')).not.toContain('hunter2-s3cret');
    expect(errors[0]).toMatch(
      /^Error: The key "tracker\.api-token" .* looks like a password or a token/,
    );
  });
});

describe('agent-factory status when no source is registered for a configured store', () => {
  it('names each store kind and offers the sample project, and exits with 2', () => {
    const { exitCode, printed, errors } = agentFactory(['status']);

    expect(exitCode).toBe(2);
    expect(printed).toEqual([]);
    expect(errors).toEqual([
      'This version of agent-factory has no source for the Tracker "jira", the Spec store "confluence" and the code "github".',
      'Try the tool on the sample project: agent-factory status --sample',
    ]);
  });

  it('names only the stores without a source', () => {
    const partial = createSourceRegistry();
    partial.register('tracker', 'jira', () => ({ facts: {} }));

    const { errors } = agentFactory(['status'], { sources: partial });

    expect(errors[0]).toBe(
      'This version of agent-factory has no source for the Spec store "confluence" and the code "github".',
    );
  });
});

describe('agent-factory status when a source cannot be read', () => {
  it('builds the snapshot from the other sources, names the one that failed and exits with 0', () => {
    const registry = registryWithEverySource();
    registry.register('tracker', 'jira', () => ({
      unavailable: 'No Jira credential found. Set the environment variable JIRA_API_TOKEN.',
    }));

    const { exitCode, printed, errors } = agentFactory(['status'], { sources: registry });

    expect(exitCode).toBe(0);
    expect(errors).toEqual([]);
    expect(printed).toEqual([
      'Note: the Tracker could not be read: No Jira credential found. Set the environment variable JIRA_API_TOKEN. What needs it shows Unknown.',
      '',
      '',
      'Drift is not set up: the project has no docs/agents/drift.md. Run /setup-agent-factory to write it.',
    ]);
  });

  it('says only that a source failed when it threw, and not what it threw', () => {
    const registry = registryWithEverySource();
    registry.register('code', 'github', () => {
      throw new Error('GET https://api.github.com/?access_token=ghp_s3cret failed');
    });

    const { exitCode, printed, errors } = agentFactory(['status'], { sources: registry });

    expect(exitCode).toBe(0);
    expect(errors).toEqual([]);
    expect(printed.join('\n')).not.toContain('ghp_s3cret');
    expect(printed).toEqual([
      'Note: the code could not be read: its source failed unexpectedly (Error). Run the tool again, and report it if it happens again. What needs it shows Unknown.',
      '',
      'payments  Spec in progress',
      '  Acts next: Feature owner Ana Pop (waits on people)',
      '',
      'Drift is not set up: the project has no docs/agents/drift.md. Run /setup-agent-factory to write it.',
    ]);
  });

  it('names the approvals as unread when the Spec store cannot be read, for they are kept there', () => {
    const registry = registryWithEverySource();
    registry.register('spec-store', 'confluence', () => ({
      unavailable: 'Confluence answered 503.',
    }));

    const { exitCode, printed } = agentFactory(['status'], { sources: registry });

    expect(exitCode).toBe(0);
    expect(printed).toEqual([
      'Note: the Spec store could not be read: Confluence answered 503. What needs it shows Unknown.',
      'Note: the approvals could not be read: Confluence answered 503. What needs it shows Unknown.',
      '',
      'payments  Unknown',
      '  Acts next: nobody',
      '',
      'Drift is not set up: the project has no docs/agents/drift.md. Run /setup-agent-factory to write it.',
    ]);
  });

  it('prints what is wrong with each source and exits with 2 when no source can be read', () => {
    const registry = registryWithEverySource();
    registry.register('tracker', 'jira', () => ({ unavailable: 'Jira refused the token.' }));
    registry.register('spec-store', 'confluence', () => ({
      unavailable: 'Confluence answered 503.',
    }));
    registry.register('code', 'github', () => ({ unavailable: 'GitHub answered 503.' }));

    const { exitCode, printed, errors } = agentFactory(['status'], { sources: registry });

    expect(exitCode).toBe(2);
    expect(printed).toEqual([]);
    expect(errors).toEqual([
      'The Tracker could not be read: Jira refused the token.',
      'The Spec store could not be read: Confluence answered 503.',
      'The code could not be read: GitHub answered 503.',
    ]);
  });

  it('lists the problems that the readable sources show when `check` runs with one source unreadable', () => {
    const registry = registryWithEverySource();
    registry.register('code', 'github', () => ({ unavailable: 'GitHub answered 503.' }));

    const { exitCode, printed } = agentFactory(['check'], { sources: registry });

    expect(exitCode).toBe(0);
    expect(printed).toEqual([
      'No problems.',
      '',
      'Drift is not set up: the project has no docs/agents/drift.md. Run /setup-agent-factory to write it.',
    ]);
  });
});

describe('agent-factory status with a source registered for each configured store', () => {
  it('prints the Features from the facts of the sources, and exits with 0', () => {
    const { exitCode, printed, errors } = agentFactory(['status'], {
      sources: registryWithEverySource(),
    });

    expect(exitCode).toBe(0);
    expect(errors).toEqual([]);
    expect(printed).toEqual([
      'payments  Spec in progress',
      '  Acts next: Feature owner Ana Pop (waits on people)',
      '',
      'Drift is not set up: the project has no docs/agents/drift.md. Run /setup-agent-factory to write it.',
    ]);
  });

  it('prints the warnings of the Project configuration on the error output and goes on', () => {
    const { exitCode, errors } = agentFactory(['status'], {
      files: {
        ...ALL_FILES,
        'docs/agents/agent-factory.md': AGENT_FACTORY.replace('---\n\n', 'colour: red\n---\n\n'),
      },
      sources: registryWithEverySource(),
    });

    expect(exitCode).toBe(0);
    expect(errors).toEqual([
      expect.stringMatching(
        /^Warning: The key "colour" in docs\/agents\/agent-factory.md is not known/,
      ),
    ]);
  });
});

describe('agent-factory status with open Questions after the Spec is approved', () => {
  it('shows the number of open Questions beside the status', () => {
    const project = inventProject()
      .feature('payments', {
        spec: 'approved',
        breakdown: 'approved',
        tickets: [{}],
        questions: [{ open: true }, { open: true }, { open: false }],
      })
      .build();
    const printed: string[] = [];

    run(
      ['status', '--sample'],
      { print: (l) => printed.push(l), printError: () => {} },
      { sample: project },
    );

    expect(printed[2]).toBe('payments  Ready (0 of 1 Tickets done) (2 open Questions)');
  });
});

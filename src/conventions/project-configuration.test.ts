import { describe, expect, it } from 'vitest';
import { parseProjectConfiguration } from './index.js';
import type { ProjectConfigurationFiles } from './index.js';

/** The three files of an invented project, as `/setup-agent-factory` would write them. */
const JIRA_WITH_CONFLUENCE: ProjectConfigurationFiles = {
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
  requirements-page: 1002
code:
  git-host: github
  repository: acme/shop
  default-branch: main
---

# Issue tracker: Jira (project SHOP) with specs in Confluence (space SHOPDOCS)

Tickets live in Jira project **SHOP**.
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

# Triage Labels
`,
  agentFactory: `---
spec-approvers:
  - name: Ana Pop
    tracker-account: 712020:0a1b2c3d
    git-host-account: anapop
breakdown-approvers:
  - name: Ana Pop
    tracker-account: 712020:0a1b2c3d
    git-host-account: anapop
  - name: Ion Radu
    git-host-account: ionradu
ticket-movers:
  - name: Ion Radu
    git-host-account: ionradu
---

# Agent factory
`,
};

const JIRA = {
  block: 'tracker:\n  kind: jira\n  site: example.atlassian.net\n  project: SHOP',
  read: { kind: 'jira', site: 'example.atlassian.net', project: 'SHOP' },
};
const GITHUB_ISSUES = {
  block: 'tracker:\n  kind: github-issues\n  repository: acme/shop',
  read: { kind: 'github-issues', repository: 'acme/shop' },
};
const LOCAL_MARKDOWN = {
  block: 'tracker:\n  kind: local-markdown\n  folder: .scratch',
  read: { kind: 'local-markdown', folder: '.scratch' },
};
const CONFLUENCE = {
  block:
    'spec-store:\n  kind: confluence\n  site: example.atlassian.net\n  space: SHOP\n  parent-page: "1001"\n  requirements-page: "1002"',
  read: {
    kind: 'confluence',
    site: 'example.atlassian.net',
    space: 'SHOP',
    parentPage: '1001',
    requirementsPage: '1002',
  },
};
const REPOSITORY_FILES = {
  block:
    'spec-store:\n  kind: repository-files\n  folder: docs/specs\n  requirements-file: docs/requirements.md',
  read: {
    kind: 'repository-files',
    folder: 'docs/specs',
    requirementsFile: 'docs/requirements.md',
  },
};
const CODE_BLOCK = 'code:\n  git-host: github\n  repository: acme/shop\n  default-branch: trunk';

/** The same Project configuration with another block in one of its files. */
function withBlock(
  file: keyof ProjectConfigurationFiles,
  block: string,
): ProjectConfigurationFiles {
  return { ...JIRA_WITH_CONFLUENCE, [file]: `---\n${block}\n---\n\n# Prose for agents\n` };
}

describe('the Project configuration', () => {
  it('is read from the blocks at the top of the three docs/agents files', () => {
    const parsed = parseProjectConfiguration(JIRA_WITH_CONFLUENCE);

    expect(parsed.configuration).toEqual({
      tracker: { kind: 'jira', site: 'example.atlassian.net', project: 'SHOP' },
      specStore: {
        kind: 'confluence',
        site: 'example.atlassian.net',
        space: 'SHOPDOCS',
        parentPage: '1001',
        requirementsPage: '1002',
      },
      code: { gitHost: 'github', repository: 'acme/shop', defaultBranch: 'main' },
      ticketStatusNames: {
        'needs-triage': 'Draft',
        'needs-info': 'Needs info',
        'ready-for-agent': 'Ready for agent',
        'ready-for-human': 'Ready for human',
        wontfix: "Won't do",
        'in-build': 'In build',
        'in-review': 'In review',
        done: 'Done',
      },
      specApprovers: [
        { name: 'Ana Pop', trackerAccount: '712020:0a1b2c3d', gitHostAccount: 'anapop' },
      ],
      breakdownApprovers: [
        { name: 'Ana Pop', trackerAccount: '712020:0a1b2c3d', gitHostAccount: 'anapop' },
        { name: 'Ion Radu', gitHostAccount: 'ionradu' },
      ],
      ticketMovers: [{ name: 'Ion Radu', gitHostAccount: 'ionradu' }],
    });
    expect(parsed.problems).toEqual([]);
  });

  it.each([
    { pair: 'Jira with Confluence', tracker: JIRA, specStore: CONFLUENCE },
    { pair: 'Jira with repository files', tracker: JIRA, specStore: REPOSITORY_FILES },
    { pair: 'GitHub Issues with Confluence', tracker: GITHUB_ISSUES, specStore: CONFLUENCE },
    {
      pair: 'GitHub Issues with repository files',
      tracker: GITHUB_ISSUES,
      specStore: REPOSITORY_FILES,
    },
    { pair: 'local markdown with Confluence', tracker: LOCAL_MARKDOWN, specStore: CONFLUENCE },
    {
      pair: 'local markdown with repository files',
      tracker: LOCAL_MARKDOWN,
      specStore: REPOSITORY_FILES,
    },
  ])('accepts the Tracker and the Spec store of $pair', ({ tracker, specStore }) => {
    const parsed = parseProjectConfiguration(
      withBlock('issueTracker', `${tracker.block}\n${specStore.block}\n${CODE_BLOCK}`),
    );

    expect(parsed.configuration.tracker).toEqual(tracker.read);
    expect(parsed.configuration.specStore).toEqual(specStore.read);
    expect(parsed.configuration.code).toEqual({
      gitHost: 'github',
      repository: 'acme/shop',
      defaultBranch: 'trunk',
    });
    expect(parsed.problems).toEqual([]);
  });
});

describe('a configuration file without a block', () => {
  it.each([
    {
      opens: 'with prose',
      text: '# Triage Labels\n\nThe skills speak in terms of five canonical triage roles.\n',
      length: 15,
    },
    { opens: 'with nothing, because it is empty', text: '', length: 0 },
    {
      opens: 'with an empty line before the block',
      text: '\n---\nticket-statuses:\n  done: Done\n---\n',
      length: 0,
    },
  ])('is an error that says how to create it, when the file opens $opens', ({ text, length }) => {
    const parsed = parseProjectConfiguration({ ...JIRA_WITH_CONFLUENCE, triageLabels: text });

    expect(parsed.problems).toEqual([
      {
        code: 'configuration-block-missing',
        severity: 'error',
        file: 'docs/agents/triage-labels.md',
        message:
          'docs/agents/triage-labels.md has no configuration block at its very top. Run /setup-agent-factory to write the block, or open the file with a line of three hyphens, then the keys, then a second line of three hyphens.',
        place: { line: 1, column: 1, length },
      },
    ]);
  });

  it('leaves its part out, and the parts of the other files are still read', () => {
    const parsed = parseProjectConfiguration({ ...JIRA_WITH_CONFLUENCE, triageLabels: '' });

    expect(Object.keys(parsed.configuration)).toEqual([
      'tracker',
      'specStore',
      'code',
      'specApprovers',
      'breakdownApprovers',
      'ticketMovers',
    ]);
  });

  it.each([
    {
      file: 'issueTracker' as const,
      path: 'docs/agents/issue-tracker.md',
    },
    {
      file: 'agentFactory' as const,
      path: 'docs/agents/agent-factory.md',
    },
  ])('names the file $path', ({ file, path }) => {
    const parsed = parseProjectConfiguration({ ...JIRA_WITH_CONFLUENCE, [file]: '# Prose only\n' });

    expect(parsed.problems.map((problem) => [problem.code, problem.file])).toEqual([
      ['configuration-block-missing', path],
    ]);
  });
});

describe('a configuration block that cannot be read', () => {
  it('is an error when no second line of three hyphens closes it', () => {
    const parsed = parseProjectConfiguration({
      ...JIRA_WITH_CONFLUENCE,
      triageLabels: '---\nticket-statuses:\n  done: Done\n\n# Triage Labels\n',
    });

    expect(parsed.problems).toEqual([
      {
        code: 'configuration-block-not-closed',
        severity: 'error',
        file: 'docs/agents/triage-labels.md',
        message:
          'The configuration block of docs/agents/triage-labels.md is opened and never closed. Add a line of three hyphens after its last key.',
        place: { line: 1, column: 1, length: 3 },
      },
    ]);
  });

  it.each([
    {
      mistake: 'a tab indents a key',
      block: 'ticket-statuses:\n\tdone: Done',
      message:
        'The configuration block of docs/agents/triage-labels.md is not valid YAML: Tabs are not allowed as indentation. Correct the block at or before this place.',
      place: { line: 3, column: 1, length: 1 },
    },
    {
      mistake: 'a key stands twice',
      block: 'ticket-statuses:\n  done: Done\n  done: Closed',
      message:
        'The configuration block of docs/agents/triage-labels.md is not valid YAML: Map keys must be unique. Correct the block at or before this place.',
      place: { line: 4, column: 3, length: 1 },
    },
    {
      mistake: 'a list is never closed, at the last line of the block',
      block: 'ticket-statuses:\n  done: [Done, Closed',
      message:
        'The configuration block of docs/agents/triage-labels.md is not valid YAML: Flow sequence in block collection must be sufficiently indented and end with a ]. Correct the block at or before this place.',
      place: { line: 3, column: 1, length: 21 },
    },
    {
      mistake: 'a value is an alias of another',
      block: 'ticket-statuses: &names\n  done: Done\nother: *names',
      message:
        'The configuration block of docs/agents/triage-labels.md uses the alias "*names", which is not read here. Write the value out where it is used.',
      place: { line: 4, column: 8, length: 6 },
    },
    {
      mistake: 'a value is an alias of what it stands in',
      block: 'ticket-statuses: &names\n  done: *names',
      message:
        'The configuration block of docs/agents/triage-labels.md uses the alias "*names", which is not read here. Write the value out where it is used.',
      place: { line: 3, column: 9, length: 6 },
    },
    {
      mistake: 'a key is not a plain text',
      block: '? [password]\n: hunter2',
      message:
        'The configuration block of docs/agents/triage-labels.md has a key that is not a plain word. Write every key as lower-case words joined by hyphens, followed by a colon.',
      place: { line: 2, column: 3, length: 10 },
    },
    {
      mistake: 'it holds a list and no keys',
      block: '- done\n- wontfix',
      message:
        'The configuration block of docs/agents/triage-labels.md holds no keys. Write it as keys with their values, each key on a line of its own, followed by a colon.',
      place: { line: 2, column: 1, length: 6 },
    },
  ])('is an error when $mistake', ({ block, message, place }) => {
    const parsed = parseProjectConfiguration(withBlock('triageLabels', block));

    expect(parsed.problems).toEqual([
      {
        code: 'configuration-block-unreadable',
        severity: 'error',
        file: 'docs/agents/triage-labels.md',
        message,
        place,
      },
    ]);
  });

  it('gives no part of the Project configuration', () => {
    const parsed = parseProjectConfiguration(
      withBlock('triageLabels', 'ticket-statuses:\n  done: Done\n  done: Closed'),
    );

    expect(parsed.configuration.ticketStatusNames).toBeUndefined();
  });
});

describe('the prose below the block', () => {
  it('is not read, whatever it holds', () => {
    const parsed = parseProjectConfiguration({
      ...JIRA_WITH_CONFLUENCE,
      triageLabels: `${JIRA_WITH_CONFLUENCE.triageLabels}
Write the block like this:

---
ticket-statuses:
  done: Closed
api-token: 12345
---

ticket-statuses: are the names of the Tracker.
`,
    });

    expect(parsed.configuration.ticketStatusNames?.done).toBe('Done');
    expect(parsed.problems).toEqual([]);
  });
});

const TICKET_STATUSES_BLOCK =
  'ticket-statuses:\n  needs-triage: Draft\n  needs-info: Needs info\n  ready-for-agent: Ready for agent\n  ready-for-human: Ready for human\n  wontfix: Dropped\n  in-build: In build\n  in-review: In review\n  done: Done';
const SPEC_STORE_AND_CODE = `${REPOSITORY_FILES.block}\n${CODE_BLOCK}`;

describe('a required key that is missing', () => {
  it.each([
    {
      key: 'tracker',
      file: 'issueTracker' as const,
      block: SPEC_STORE_AND_CODE,
      path: 'docs/agents/issue-tracker.md',
      message:
        'The key "tracker" is missing in docs/agents/issue-tracker.md. Add it with the keys that say where the Tickets are, or run /setup-agent-factory to write them.',
      place: { line: 1, column: 1, length: 3 },
    },
    {
      key: 'tracker.kind',
      file: 'issueTracker' as const,
      block: `tracker:\n  site: example.atlassian.net\n${SPEC_STORE_AND_CODE}`,
      path: 'docs/agents/issue-tracker.md',
      message:
        'The key "tracker.kind" is missing in docs/agents/issue-tracker.md. Add it with the kind of Tracker: jira, github-issues or local-markdown.',
      place: { line: 2, column: 1, length: 7 },
    },
    {
      key: 'tracker.project',
      file: 'issueTracker' as const,
      block: `tracker:\n  kind: jira\n  site: example.atlassian.net\n${SPEC_STORE_AND_CODE}`,
      path: 'docs/agents/issue-tracker.md',
      message:
        'The key "tracker.project" is missing in docs/agents/issue-tracker.md. Add it with the key of the Jira project, such as "SHOP".',
      place: { line: 2, column: 1, length: 7 },
    },
    {
      key: 'code.default-branch',
      file: 'issueTracker' as const,
      block: `${JIRA.block}\n${REPOSITORY_FILES.block}\ncode:\n  git-host: github\n  repository: acme/shop`,
      path: 'docs/agents/issue-tracker.md',
      message:
        'The key "code.default-branch" is missing in docs/agents/issue-tracker.md. Add it with the name of the default branch, such as "main".',
      place: { line: 10, column: 1, length: 4 },
    },
    {
      key: 'ticket-statuses.in-build',
      file: 'triageLabels' as const,
      block:
        'ticket-statuses:\n  needs-triage: Draft\n  needs-info: Needs info\n  ready-for-agent: Ready for agent\n  ready-for-human: Ready for human\n  wontfix: Dropped\n  in-review: In review\n  done: Done',
      path: 'docs/agents/triage-labels.md',
      message:
        'The key "ticket-statuses.in-build" is missing in docs/agents/triage-labels.md. Add it with the name your Tracker uses for the Ticket status in-build, such as "In build".',
      place: { line: 2, column: 1, length: 15 },
    },
    {
      key: 'breakdown-approvers',
      file: 'agentFactory' as const,
      block:
        'spec-approvers:\n  - name: Ana Pop\n    git-host-account: anapop\nticket-movers:\n  - name: Ana Pop\n    git-host-account: anapop',
      path: 'docs/agents/agent-factory.md',
      message:
        'The key "breakdown-approvers" is missing in docs/agents/agent-factory.md. Add it with the list of people who may approve Ticket breakdowns, each with a name and an account, or run /setup-agent-factory to write them.',
      place: { line: 1, column: 1, length: 3 },
    },
    {
      key: 'ticket-movers[2].name',
      file: 'agentFactory' as const,
      block:
        'spec-approvers:\n  - name: Ana Pop\n    git-host-account: anapop\nbreakdown-approvers:\n  - name: Ana Pop\n    git-host-account: anapop\nticket-movers:\n  - name: Ana Pop\n    git-host-account: anapop\n  - git-host-account: ionradu',
      path: 'docs/agents/agent-factory.md',
      message:
        'The key "ticket-movers[2].name" is missing in docs/agents/agent-factory.md. Add it with the name to show for the person, such as "Ana Pop".',
      place: { line: 11, column: 5, length: 25 },
    },
  ])(
    'is an error that names the file and the key $key',
    ({ key, file, block, path, message, place }) => {
      const parsed = parseProjectConfiguration(withBlock(file, block));

      expect(parsed.problems).toEqual([
        { code: 'configuration-key-missing', severity: 'error', file: path, key, message, place },
      ]);
    },
  );

  it('leaves out the part it belongs to, and the other parts of the file are still read', () => {
    const parsed = parseProjectConfiguration(
      withBlock(
        'issueTracker',
        `tracker:\n  kind: jira\n  site: example.atlassian.net\n${SPEC_STORE_AND_CODE}`,
      ),
    );

    expect(parsed.configuration.tracker).toBeUndefined();
    expect(parsed.configuration.specStore).toEqual(REPOSITORY_FILES.read);
  });

  it('is reported once for a group of keys, and not for each key of the group', () => {
    const parsed = parseProjectConfiguration(withBlock('triageLabels', 'refresh: 20'));

    expect(parsed.problems.map((problem) => [problem.code, problem.key])).toEqual([
      ['configuration-key-missing', 'ticket-statuses'],
      ['configuration-key-unknown', 'refresh'],
    ]);
  });
});

const ANA = '  - name: Ana Pop\n    git-host-account: anapop';
const EVERYBODY_IS_ANA = `spec-approvers:\n${ANA}\nbreakdown-approvers:\n${ANA}\nticket-movers:\n${ANA}`;

describe('a key with a value of the wrong kind', () => {
  it.each([
    {
      key: 'tracker.site',
      file: 'issueTracker' as const,
      block: `tracker:\n  kind: jira\n  site: [a.atlassian.net, b.atlassian.net]\n  project: SHOP\n${SPEC_STORE_AND_CODE}`,
      path: 'docs/agents/issue-tracker.md',
      message:
        'The key "tracker.site" in docs/agents/issue-tracker.md is a list, and it has to be a text. Write it as the address of the Jira site, such as "example.atlassian.net".',
      place: { line: 4, column: 3, length: 4 },
    },
    {
      key: 'tracker.project',
      file: 'issueTracker' as const,
      block: `tracker:\n  kind: jira\n  site: example.atlassian.net\n  project:\n${SPEC_STORE_AND_CODE}`,
      path: 'docs/agents/issue-tracker.md',
      message:
        'The key "tracker.project" in docs/agents/issue-tracker.md is empty, and it has to be a text. Write it as the key of the Jira project, such as "SHOP".',
      place: { line: 5, column: 3, length: 7 },
    },
    {
      key: 'spec-store.requirements-file',
      file: 'issueTracker' as const,
      block: `${JIRA.block}\nspec-store:\n  kind: repository-files\n  folder: docs/specs\n  requirements-file:\n    path: docs/requirements.md\n${CODE_BLOCK}`,
      path: 'docs/agents/issue-tracker.md',
      message:
        'The key "spec-store.requirements-file" in docs/agents/issue-tracker.md is a group of keys, and it has to be a text. Write it as the file with the list of Requirements, such as "docs/requirements.md".',
      place: { line: 9, column: 3, length: 17 },
    },
    {
      key: 'code',
      file: 'issueTracker' as const,
      block: `${JIRA.block}\n${REPOSITORY_FILES.block}\ncode: acme/shop`,
      path: 'docs/agents/issue-tracker.md',
      message:
        'The key "code" in docs/agents/issue-tracker.md is a text, and it has to be a group of keys. Write it as the keys that say where the code is.',
      place: { line: 10, column: 1, length: 4 },
    },
    {
      key: 'ticket-statuses.done',
      file: 'triageLabels' as const,
      block:
        'ticket-statuses:\n  needs-triage: Draft\n  needs-info: Needs info\n  ready-for-agent: Ready for agent\n  ready-for-human: Ready for human\n  wontfix: Dropped\n  in-build: In build\n  in-review: In review\n  done: [Done, Closed]',
      path: 'docs/agents/triage-labels.md',
      message:
        'The key "ticket-statuses.done" in docs/agents/triage-labels.md is a list, and it has to be a text. Write it as the name your Tracker uses for the Ticket status done, such as "Done".',
      place: { line: 10, column: 3, length: 4 },
    },
    {
      key: 'spec-approvers',
      file: 'agentFactory' as const,
      block: `spec-approvers: Ana Pop\nbreakdown-approvers:\n${ANA}\nticket-movers:\n${ANA}`,
      path: 'docs/agents/agent-factory.md',
      message:
        'The key "spec-approvers" in docs/agents/agent-factory.md is a text, and it has to be a list. Write it as the list of people who may approve Specs, each with a name and an account.',
      place: { line: 2, column: 1, length: 14 },
    },
    {
      key: 'spec-approvers',
      file: 'agentFactory' as const,
      block: `spec-approvers: []\nbreakdown-approvers:\n${ANA}\nticket-movers:\n${ANA}`,
      path: 'docs/agents/agent-factory.md',
      message:
        'The key "spec-approvers" in docs/agents/agent-factory.md is empty, and it has to be a list. Write it as the list of people who may approve Specs, each with a name and an account.',
      place: { line: 2, column: 1, length: 14 },
    },
    {
      key: 'ticket-movers[2]',
      file: 'agentFactory' as const,
      block: `${EVERYBODY_IS_ANA}\n  - Ion Radu`,
      path: 'docs/agents/agent-factory.md',
      message:
        'The key "ticket-movers[2]" in docs/agents/agent-factory.md is a text, and it has to be a group of keys. Write it as a person, with the keys "name", "tracker-account" and "git-host-account".',
      place: { line: 11, column: 5, length: 8 },
    },
  ])(
    'is an error that names the file and the key $key',
    ({ key, file, block, path, message, place }) => {
      const parsed = parseProjectConfiguration(withBlock(file, block));

      expect(parsed.problems).toEqual([
        {
          code: 'configuration-value-wrong-kind',
          severity: 'error',
          file: path,
          key,
          message,
          place,
        },
      ]);
    },
  );

  it.each([
    {
      key: 'a key that may be left out',
      block: `${JIRA.block}\nspec-store:\n  kind: repository-files\n  folder: docs/specs\n  requirements-file: [a.md]\n${CODE_BLOCK}`,
      part: 'specStore' as const,
      file: 'issueTracker' as const,
    },
    {
      key: 'one person of a list',
      block: `${EVERYBODY_IS_ANA}\n  - Ion Radu`,
      part: 'ticketMovers' as const,
      file: 'agentFactory' as const,
    },
  ])('leaves out the part it belongs to, also for $key', ({ block, part, file }) => {
    const parsed = parseProjectConfiguration(withBlock(file, block));

    expect(parsed.configuration[part]).toBeUndefined();
  });

  it('is no error for a number or a word of YAML where a text is asked for', () => {
    const parsed = parseProjectConfiguration(
      withBlock(
        'issueTracker',
        `${JIRA.block}\nspec-store:\n  kind: confluence\n  site: example.atlassian.net\n  space: 2024\n  parent-page: 0012\n${CODE_BLOCK.replace('trunk', 'yes')}`,
      ),
    );

    expect(parsed.configuration.specStore).toEqual({
      kind: 'confluence',
      site: 'example.atlassian.net',
      space: '2024',
      parentPage: '0012',
    });
    expect(parsed.configuration.code?.defaultBranch).toBe('yes');
    expect(parsed.problems).toEqual([]);
  });
});

describe('a kind of store that is not known', () => {
  it.each([
    {
      key: 'tracker.kind',
      block: `tracker:\n  kind: trello\n  board: shop\n${SPEC_STORE_AND_CODE}`,
      message:
        'The key "tracker.kind" in docs/agents/issue-tracker.md names "trello", which is not a kind of Tracker that this version reads. Write jira, github-issues or local-markdown.',
      place: { line: 3, column: 9, length: 6 },
    },
    {
      key: 'spec-store.kind',
      block: `${JIRA.block}\nspec-store:\n  kind: Confluence\n${CODE_BLOCK}`,
      message:
        'The key "spec-store.kind" in docs/agents/issue-tracker.md names "Confluence", which is not a kind of Spec store that this version reads. Write confluence or repository-files.',
      place: { line: 7, column: 9, length: 10 },
    },
    {
      key: 'code.git-host',
      block: `${JIRA.block}\n${REPOSITORY_FILES.block}\ncode:\n  git-host: gitlab\n  repository: acme/shop\n  default-branch: main`,
      message:
        'The key "code.git-host" in docs/agents/issue-tracker.md names "gitlab", which is not a kind of git host that this version reads. Write github.',
      place: { line: 11, column: 13, length: 6 },
    },
  ])(
    'is an error at $key, and the other keys of the store are left alone',
    ({ key, block, message, place }) => {
      const parsed = parseProjectConfiguration(withBlock('issueTracker', block));

      expect(parsed.problems).toEqual([
        {
          code: 'configuration-value-unknown',
          severity: 'error',
          file: 'docs/agents/issue-tracker.md',
          key,
          message,
          place,
        },
      ]);
    },
  );
});

describe('the keys of a store whose kind is not known', () => {
  it('are not judged, because nothing says which keys belong to it', () => {
    const parsed = parseProjectConfiguration(
      withBlock('issueTracker', `tracker:\n  kind: trello\n  board: shop\n${SPEC_STORE_AND_CODE}`),
    );

    expect(parsed.problems.map((problem) => problem.key)).toEqual(['tracker.kind']);
  });
});

describe('a key the parser does not know', () => {
  it.each([
    {
      key: 'refresh-seconds',
      file: 'triageLabels' as const,
      block: `${TICKET_STATUSES_BLOCK}\nrefresh-seconds: 20`,
      path: 'docs/agents/triage-labels.md',
      message:
        'The key "refresh-seconds" in docs/agents/triage-labels.md is not known to this version of the tool and is not read. Check its spelling. The keys read here are: ticket-statuses, question-statuses.',
      place: { line: 11, column: 1, length: 15 },
    },
    {
      key: 'tracker.board',
      file: 'issueTracker' as const,
      block: `${JIRA.block}\n  board: 209\n${SPEC_STORE_AND_CODE}`,
      path: 'docs/agents/issue-tracker.md',
      message:
        'The key "tracker.board" in docs/agents/issue-tracker.md is not known to this version of the tool and is not read. Check its spelling. The keys read here are: kind, site, project, epic-statuses.',
      place: { line: 6, column: 3, length: 5 },
    },
    {
      key: 'tracker.repository',
      file: 'issueTracker' as const,
      block: `${JIRA.block}\n  repository: acme/shop\n${SPEC_STORE_AND_CODE}`,
      path: 'docs/agents/issue-tracker.md',
      message:
        'The key "tracker.repository" in docs/agents/issue-tracker.md is not known to this version of the tool and is not read. Check its spelling. The keys read here are: kind, site, project, epic-statuses.',
      place: { line: 6, column: 3, length: 10 },
    },
    {
      key: 'code.defaultBranch',
      file: 'issueTracker' as const,
      block: `${JIRA.block}\n${REPOSITORY_FILES.block}\n${CODE_BLOCK}\n  defaultBranch: main`,
      path: 'docs/agents/issue-tracker.md',
      message:
        'The key "code.defaultBranch" in docs/agents/issue-tracker.md is not known to this version of the tool and is not read. Check its spelling. The keys read here are: git-host, repository, default-branch.',
      place: { line: 14, column: 3, length: 13 },
    },
    {
      key: 'spec-approvers[1].email',
      file: 'agentFactory' as const,
      block: `spec-approvers:\n${ANA}\n    email: ana@example.com\nbreakdown-approvers:\n${ANA}\nticket-movers:\n${ANA}`,
      path: 'docs/agents/agent-factory.md',
      message:
        'The key "spec-approvers[1].email" in docs/agents/agent-factory.md is not known to this version of the tool and is not read. Check its spelling. The keys read here are: name, tracker-account, git-host-account.',
      place: { line: 5, column: 5, length: 5 },
    },
  ])(
    'is a warning that names the file and the key $key',
    ({ key, file, block, path, message, place }) => {
      const parsed = parseProjectConfiguration(withBlock(file, block));

      expect(parsed.problems).toEqual([
        { code: 'configuration-key-unknown', severity: 'warning', file: path, key, message, place },
      ]);
    },
  );

  it('does not stop the part it stands in from being read', () => {
    const parsed = parseProjectConfiguration(
      withBlock('issueTracker', `${JIRA.block}\n  board: 209\n${SPEC_STORE_AND_CODE}`),
    );

    expect(parsed.configuration.tracker).toEqual(JIRA.read);
  });
});

describe('a key whose name suggests a password or a token', () => {
  it('is an error that says to remove it', () => {
    const parsed = parseProjectConfiguration(
      withBlock('issueTracker', `${JIRA.block}\n  api-token: hunter2\n${SPEC_STORE_AND_CODE}`),
    );

    expect(parsed.problems).toEqual([
      {
        code: 'configuration-key-secret',
        severity: 'error',
        file: 'docs/agents/issue-tracker.md',
        key: 'tracker.api-token',
        message:
          'The key "tracker.api-token" in docs/agents/issue-tracker.md looks like a password or a token. Remove it with its value: the file is committed, and no secret is part of the Project configuration. Each person keeps their credentials on their own machine.',
        place: { line: 6, column: 3, length: 9 },
      },
    ]);
  });

  it.each([
    'password',
    'jira_api_token',
    'githubToken',
    'accesstoken',
    'APIToken',
    'client-secret',
    'clientsecret',
    'API-KEY',
    'apikey',
    'private-key',
    'secretkey',
    'ssh-key',
    'credentials',
    'creds',
    'passwd',
    'pwd',
    'passphrase',
    'bearer',
    'token-limit',
  ])('is seen in the key %s', (key) => {
    const parsed = parseProjectConfiguration(
      withBlock('triageLabels', `${TICKET_STATUSES_BLOCK}\n${key}: hunter2`),
    );

    expect(parsed.problems.map((problem) => problem.code)).toEqual(['configuration-key-secret']);
  });

  it.each([
    {
      where: 'at the top of a block',
      file: 'triageLabels' as const,
      block: `token: abc\n${TICKET_STATUSES_BLOCK}`,
      key: 'token',
    },
    {
      where: 'under a key the parser does not know',
      file: 'triageLabels' as const,
      block: `${TICKET_STATUSES_BLOCK}\nsign-in:\n  jira:\n    token: abc`,
      key: 'sign-in.jira.token',
    },
    {
      where: 'on a person',
      file: 'agentFactory' as const,
      block: `${EVERYBODY_IS_ANA}\n    password: abc`,
      key: 'ticket-movers[1].password',
    },
    {
      where: 'under a store of a kind that is not known',
      file: 'issueTracker' as const,
      block: `tracker:\n  kind: trello\n  token: abc\n${SPEC_STORE_AND_CODE}`,
      key: 'tracker.token',
    },
  ])('is found $where', ({ file, block, key }) => {
    const parsed = parseProjectConfiguration(withBlock(file, block));

    expect(
      parsed.problems
        .filter((problem) => problem.code === 'configuration-key-secret')
        .map((problem) => problem.key),
    ).toEqual([key]);
  });

  it('never has its value repeated in a message', () => {
    const parsed = parseProjectConfiguration(
      withBlock('issueTracker', `${JIRA.block}\n  api-token: hunter2\n${SPEC_STORE_AND_CODE}`),
    );

    expect(parsed.problems.filter((problem) => problem.message.includes('hunter2'))).toEqual([]);
  });

  it.each([
    'tracker-account',
    'ticket-movers',
    'site',
    'key-of-the-project',
    'passenger',
    'keyboard',
  ])('is not seen in the ordinary key %s', (key) => {
    const parsed = parseProjectConfiguration(
      withBlock('triageLabels', `${TICKET_STATUSES_BLOCK}\n${key}: abc`),
    );

    expect(parsed.problems.map((problem) => problem.code)).toEqual(['configuration-key-unknown']);
  });
});

describe('a person without an account', () => {
  it('is an error, because no approval could be matched to the person', () => {
    const parsed = parseProjectConfiguration(
      withBlock('agentFactory', `${EVERYBODY_IS_ANA}\n  - name: Ion Radu`),
    );

    expect(parsed.problems).toEqual([
      {
        code: 'configuration-person-without-account',
        severity: 'error',
        file: 'docs/agents/agent-factory.md',
        key: 'ticket-movers[2]',
        message:
          'The key "ticket-movers[2]" in docs/agents/agent-factory.md names a person without an account. Add "tracker-account", "git-host-account" or both, so that what the person does in the Tracker or on the git host can be matched to the list.',
        place: { line: 11, column: 5, length: 14 },
      },
    ]);
  });

  it('leaves out the list the person stands in', () => {
    const parsed = parseProjectConfiguration(
      withBlock('agentFactory', `${EVERYBODY_IS_ANA}\n  - name: Ion Radu`),
    );

    expect(parsed.configuration.ticketMovers).toBeUndefined();
  });

  it.each([
    { account: 'tracker-account', read: { name: 'Ion Radu', trackerAccount: 'ion' } },
    { account: 'git-host-account', read: { name: 'Ion Radu', gitHostAccount: 'ion' } },
  ])('is not what a person with only a $account is', ({ account, read }) => {
    const parsed = parseProjectConfiguration(
      withBlock('agentFactory', `${EVERYBODY_IS_ANA}\n  - name: Ion Radu\n    ${account}: ion`),
    );

    expect(parsed.configuration.ticketMovers).toEqual([
      { name: 'Ana Pop', gitHostAccount: 'anapop' },
      read,
    ]);
    expect(parsed.problems).toEqual([]);
  });
});

describe('the block as YAML', () => {
  it('may carry comments and quoted texts', () => {
    const parsed = parseProjectConfiguration(
      withBlock(
        'issueTracker',
        `# Written by /setup-agent-factory\ntracker:\n  kind: jira # the Tracker\n  site: "example.atlassian.net"\n  project: 'SHOP'\n${SPEC_STORE_AND_CODE}`,
      ),
    );

    expect(parsed.configuration.tracker).toEqual(JIRA.read);
    expect(parsed.problems).toEqual([]);
  });

  it('may end its lines the way Windows does', () => {
    const parsed = parseProjectConfiguration({
      ...JIRA_WITH_CONFLUENCE,
      triageLabels: `---\r\n${TICKET_STATUSES_BLOCK.replaceAll('\n', '\r\n')}\r\n---\r\n\r\n# Triage Labels\r\n`,
    });

    expect(parsed.configuration.ticketStatusNames?.done).toBe('Done');
  });

  it('gives places that leave out the end of a line, also the way Windows ends it', () => {
    const parsed = parseProjectConfiguration({
      ...JIRA_WITH_CONFLUENCE,
      agentFactory: `---\r\n${EVERYBODY_IS_ANA.replaceAll('\n', '\r\n')}\r\n  - name: Ion Radu\r\n---\r\n`,
    });

    expect(parsed.problems.map((problem) => problem.place)).toEqual([
      { line: 11, column: 5, length: 14 },
    ]);
  });

  it('may follow a byte order mark', () => {
    const parsed = parseProjectConfiguration({
      ...JIRA_WITH_CONFLUENCE,
      triageLabels: `\uFEFF---\n${TICKET_STATUSES_BLOCK}\n---\n`,
    });

    expect(parsed.configuration.ticketStatusNames?.done).toBe('Done');
  });

  it.each([
    { written: 'only spaces in quotes', value: '"  "' },
    { written: 'the tilde that stands for nothing in YAML', value: '~' },
    { written: 'the word null', value: 'null' },
  ])('reads $written as an empty value', ({ value }) => {
    const parsed = parseProjectConfiguration(
      withBlock(
        'issueTracker',
        `tracker:\n  kind: jira\n  site: ${value}\n  project: SHOP\n${SPEC_STORE_AND_CODE}`,
      ),
    );

    expect(parsed.problems.map((problem) => problem.message)).toEqual([
      'The key "tracker.site" in docs/agents/issue-tracker.md is empty, and it has to be a text. Write it as the address of the Jira site, such as "example.atlassian.net".',
    ]);
  });

  it('takes a text of several lines for a value of the wrong kind', () => {
    const parsed = parseProjectConfiguration(
      withBlock(
        'issueTracker',
        `tracker:\n  kind: jira\n  site: |\n    a.atlassian.net\n    b.atlassian.net\n  project: SHOP\n${SPEC_STORE_AND_CODE}`,
      ),
    );

    expect(parsed.problems).toEqual([
      {
        code: 'configuration-value-wrong-kind',
        severity: 'error',
        file: 'docs/agents/issue-tracker.md',
        key: 'tracker.site',
        message:
          'The key "tracker.site" in docs/agents/issue-tracker.md is a text of several lines, and it has to be a text of one line. Write it as the address of the Jira site, such as "example.atlassian.net".',
        place: { line: 4, column: 3, length: 4 },
      },
    ]);
  });
});

describe('the problems of a Project configuration', () => {
  it('come file by file, and inside a file in the order they stand in it', () => {
    const parsed = parseProjectConfiguration({
      issueTracker: `---\nboard: 209\ntracker:\n  kind: jira\n  password: abc\n  site: example.atlassian.net\n${SPEC_STORE_AND_CODE}\n---\n`,
      triageLabels: '# Triage Labels\n',
      agentFactory: `---\n${EVERYBODY_IS_ANA}\n  - name: Ion Radu\nextra: 1\n---\n`,
    });

    expect(
      parsed.problems.map((problem) => [problem.file, problem.place.line, problem.code]),
    ).toEqual([
      ['docs/agents/issue-tracker.md', 2, 'configuration-key-unknown'],
      ['docs/agents/issue-tracker.md', 3, 'configuration-key-missing'],
      ['docs/agents/issue-tracker.md', 5, 'configuration-key-secret'],
      ['docs/agents/triage-labels.md', 1, 'configuration-block-missing'],
      ['docs/agents/agent-factory.md', 11, 'configuration-person-without-account'],
      ['docs/agents/agent-factory.md', 12, 'configuration-key-unknown'],
    ]);
  });
});

describe('the pinned version of the tool in the Project configuration', () => {
  it('is read from the key agent-factory-version of agent-factory.md', () => {
    const parsed = parseProjectConfiguration(
      withBlock('agentFactory', `agent-factory-version: 1.4.0\n${EVERYBODY_IS_ANA}`),
    );

    expect(parsed.problems).toEqual([]);
    expect(parsed.configuration.agentFactoryVersion).toBe('1.4.0');
  });

  it('is left out when the key is not there, because a project with a Node.js package file pins it there', () => {
    const parsed = parseProjectConfiguration(JIRA_WITH_CONFLUENCE);

    expect(parsed.configuration).not.toHaveProperty('agentFactoryVersion');
  });

  it('is an error when it is empty', () => {
    const parsed = parseProjectConfiguration(
      withBlock('agentFactory', `agent-factory-version:\n${EVERYBODY_IS_ANA}`),
    );

    expect(parsed.problems.map((problem) => problem.code)).toEqual([
      'configuration-value-wrong-kind',
    ]);
    expect(parsed.problems[0]?.key).toBe('agent-factory-version');
  });
});

describe('the refresh interval of the dashboard in the Project configuration', () => {
  it('is read as seconds from the key refresh-interval-seconds of agent-factory.md', () => {
    const parsed = parseProjectConfiguration(
      withBlock('agentFactory', `refresh-interval-seconds: 45\n${EVERYBODY_IS_ANA}`),
    );

    expect(parsed.problems).toEqual([]);
    expect(parsed.configuration.refreshIntervalSeconds).toBe(45);
  });

  it('is left out when the key is not there, so that the dashboard uses its default', () => {
    const parsed = parseProjectConfiguration(JIRA_WITH_CONFLUENCE);

    expect(parsed.configuration).not.toHaveProperty('refreshIntervalSeconds');
  });

  it.each(['soon', '0', '4', '-20', '2.5', '86401'])(
    'is an error when it is %s, and says what to write',
    (written) => {
      const parsed = parseProjectConfiguration(
        withBlock('agentFactory', `refresh-interval-seconds: ${written}\n${EVERYBODY_IS_ANA}`),
      );

      expect(parsed.problems.map(({ code, key }) => [code, key])).toEqual([
        ['configuration-value-wrong-kind', 'refresh-interval-seconds'],
      ]);
      expect(parsed.problems[0]?.message).toContain('a whole number of seconds from 5 to 86400');
      expect(parsed.configuration).not.toHaveProperty('refreshIntervalSeconds');
    },
  );
});

const EPIC_STATUSES_BLOCK =
  '  epic-statuses:\n    spec-awaiting-approval: Spec awaiting approval\n    spec-approved: Breakdown awaiting approval\n    breakdown-approved: Ready\n    dropped: Dropped';
const JIRA_TRACKER = 'tracker:\n  kind: jira\n  site: example.atlassian.net\n  project: SHOP';

describe('the Epic statuses of a Jira Tracker in the Project configuration', () => {
  it('are the names of the statuses that mean Spec awaiting approval, Spec approved, breakdown approved and dropped', () => {
    const parsed = parseProjectConfiguration(
      withBlock('issueTracker', `${JIRA_TRACKER}\n${EPIC_STATUSES_BLOCK}\n${SPEC_STORE_AND_CODE}`),
    );

    expect(parsed.problems).toEqual([]);
    expect(parsed.configuration.tracker).toEqual({
      kind: 'jira',
      site: 'example.atlassian.net',
      project: 'SHOP',
      epicStatuses: {
        specAwaitingApproval: 'Spec awaiting approval',
        specApproved: 'Breakdown awaiting approval',
        breakdownApproved: 'Ready',
        dropped: 'Dropped',
      },
    });
  });

  it('are left out of the Tracker when the Project configuration does not name them', () => {
    const parsed = parseProjectConfiguration(JIRA_WITH_CONFLUENCE);

    expect(parsed.configuration.tracker).toEqual({
      kind: 'jira',
      site: 'example.atlassian.net',
      project: 'SHOP',
    });
  });

  it.each([
    {
      key: 'spec-awaiting-approval',
      block: EPIC_STATUSES_BLOCK.replace(
        '    spec-awaiting-approval: Spec awaiting approval\n',
        '',
      ),
      message:
        'The key "tracker.epic-statuses.spec-awaiting-approval" is missing in docs/agents/issue-tracker.md. Add it with the name Jira uses for the Epic status that means the Spec awaits approval, such as "Spec awaiting approval".',
    },
    {
      key: 'spec-approved',
      block: EPIC_STATUSES_BLOCK.replace('    spec-approved: Breakdown awaiting approval\n', ''),
      message:
        'The key "tracker.epic-statuses.spec-approved" is missing in docs/agents/issue-tracker.md. Add it with the name Jira uses for the Epic status that means the Spec was approved, such as "Breakdown awaiting approval".',
    },
    {
      key: 'breakdown-approved',
      block: EPIC_STATUSES_BLOCK.replace('    breakdown-approved: Ready\n', ''),
      message:
        'The key "tracker.epic-statuses.breakdown-approved" is missing in docs/agents/issue-tracker.md. Add it with the name Jira uses for the Epic status that means the breakdown was approved, such as "Ready".',
    },
    {
      key: 'dropped',
      block: EPIC_STATUSES_BLOCK.replace('\n    dropped: Dropped', ''),
      message:
        'The key "tracker.epic-statuses.dropped" is missing in docs/agents/issue-tracker.md. Add it with the name Jira uses for the Epic status that means a dropped Feature, such as "Dropped".',
    },
  ])('are an error when the key $key is missing', ({ key, block, message }) => {
    const parsed = parseProjectConfiguration(
      withBlock('issueTracker', `${JIRA_TRACKER}\n${block}\n${SPEC_STORE_AND_CODE}`),
    );

    expect(
      parsed.problems.map(({ code, severity, key: path, message: text }) => ({
        code,
        severity,
        path,
        text,
      })),
    ).toEqual([
      {
        code: 'configuration-key-missing',
        severity: 'error',
        path: `tracker.epic-statuses.${key}`,
        text: message,
      },
    ]);
    expect(parsed.configuration.tracker).toBeUndefined();
  });
});

const QUESTION_STATUSES_BLOCK =
  'question-statuses:\n  open: Open\n  answered: Answered\n  closed: Closed';

describe('the Question status names in the Project configuration', () => {
  it('are the names the Tracker uses for an open, an answered and a closed Question', () => {
    const parsed = parseProjectConfiguration({
      ...JIRA_WITH_CONFLUENCE,
      triageLabels: `---\n${TICKET_STATUSES_BLOCK}\n${QUESTION_STATUSES_BLOCK}\n---\n`,
    });

    expect(parsed.problems).toEqual([]);
    expect(parsed.configuration.questionStatusNames).toEqual({
      open: 'Open',
      answered: 'Answered',
      closed: 'Closed',
    });
  });

  it('are left out when the Project configuration does not name them', () => {
    const parsed = parseProjectConfiguration(JIRA_WITH_CONFLUENCE);

    expect(parsed.configuration).not.toHaveProperty('questionStatusNames');
  });

  it('are an error when one of the three is missing', () => {
    const parsed = parseProjectConfiguration({
      ...JIRA_WITH_CONFLUENCE,
      triageLabels: `---\n${TICKET_STATUSES_BLOCK}\nquestion-statuses:\n  open: Open\n  closed: Closed\n---\n`,
    });

    expect(parsed.problems.map(({ code, key }) => [code, key])).toEqual([
      ['configuration-key-missing', 'question-statuses.answered'],
    ]);
    expect(parsed.configuration).not.toHaveProperty('questionStatusNames');
  });
});

describe('the place of the inventory of legacy entry points', () => {
  const specStoreWith = (lines: string): ProjectConfigurationFiles =>
    withBlock('issueTracker', `${JIRA.block}\n${lines}\n${CODE_BLOCK}`);
  const CONFLUENCE_LINES =
    'spec-store:\n  kind: confluence\n  site: example.atlassian.net\n  space: SHOP\n  parent-page: "1001"';
  const FILES_LINES = 'spec-store:\n  kind: repository-files\n  folder: docs/specs';

  it('is the page that the key "inventory-page" of a Confluence Spec store names', () => {
    const parsed = parseProjectConfiguration(
      specStoreWith(`${CONFLUENCE_LINES}\n  inventory-page: Legacy system`),
    );

    expect(parsed.problems).toEqual([]);
    expect(parsed.configuration.specStore).toEqual({
      kind: 'confluence',
      site: 'example.atlassian.net',
      space: 'SHOP',
      parentPage: '1001',
      inventoryPage: 'Legacy system',
    });
  });

  it('is the file that the key "inventory-file" of a repository-files Spec store names', () => {
    const parsed = parseProjectConfiguration(
      specStoreWith(`${FILES_LINES}\n  inventory-file: legacy/entry-points.md`),
    );

    expect(parsed.problems).toEqual([]);
    expect(parsed.configuration.specStore).toEqual({
      kind: 'repository-files',
      folder: 'docs/specs',
      inventoryFile: 'legacy/entry-points.md',
    });
  });

  it.each([
    ['a Confluence Spec store', CONFLUENCE_LINES],
    ['a repository-files Spec store', FILES_LINES],
  ])('is left out of %s that does not name it, so that coverage is off', (_store, lines) => {
    const { configuration, problems } = parseProjectConfiguration(specStoreWith(lines));

    expect(problems).toEqual([]);
    expect(configuration.specStore).not.toHaveProperty('inventoryPage');
    expect(configuration.specStore).not.toHaveProperty('inventoryFile');
  });

  it.each([
    {
      key: 'spec-store.inventory-page',
      lines: `${CONFLUENCE_LINES}\n  inventory-page: [Legacy system]`,
      message:
        'The key "spec-store.inventory-page" in docs/agents/issue-tracker.md is a list, and it has to be a text. Write it as the title of the page with the inventory of legacy entry points, such as "Legacy system".',
    },
    {
      key: 'spec-store.inventory-file',
      lines: `${FILES_LINES}\n  inventory-file:`,
      message:
        'The key "spec-store.inventory-file" in docs/agents/issue-tracker.md is empty, and it has to be a text. Write it as the file with the inventory of legacy entry points, such as "legacy/entry-points.md".',
    },
  ])('is checked like the other keys: $key', ({ key, lines, message }) => {
    const { problems } = parseProjectConfiguration(specStoreWith(lines));

    expect(problems.map((problem) => [problem.code, problem.key, problem.message])).toEqual([
      ['configuration-value-wrong-kind', key, message],
    ]);
  });

  it('is reported as unknown when the key belongs to the other kind of Spec store', () => {
    const { problems } = parseProjectConfiguration(
      specStoreWith(`${FILES_LINES}\n  inventory-page: Legacy system`),
    );

    expect(problems.map((problem) => [problem.code, problem.key])).toEqual([
      ['configuration-key-unknown', 'spec-store.inventory-page'],
    ]);
  });
});

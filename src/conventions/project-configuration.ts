import { readConfigurationBlock } from './configuration-block.js';
import { keyReader } from './configuration-keys.js';
import { findSecretKeys } from './configuration-secrets.js';
import type { KeyReader } from './configuration-keys.js';
import type {
  CodeStore,
  ConfigurationFile,
  DriftConfiguration,
  ConfigurationProblem,
  EpicStatusNames,
  ParsedProjectConfiguration,
  Person,
  QuestionStatusNames,
  ProjectConfigurationFiles,
  SpecStore,
  TicketStatus,
  Tracker,
} from './configuration-types.js';
import {
  DEFAULT_ACCEPTED_COMMITS_FILE,
  DEFAULT_EXEMPT_COMMIT_TYPES,
  DEFAULT_INVENTORY_FILE,
  DEFAULT_INVENTORY_PAGE,
  DEFAULT_REFRESH_INTERVAL_SECONDS,
  MAX_REFRESH_INTERVAL_SECONDS,
  MIN_REFRESH_INTERVAL_SECONDS,
} from './configuration-types.js';
import { byPlace } from './text-positions.js';

/**
 * Reads the Project configuration from the structured blocks at the top of the `docs/agents/`
 * files. Reads no file and calls no network: the caller passes the text of each file in. Checks
 * form only: whether an address leads anywhere is found out by whoever uses it.
 */
export function parseProjectConfiguration(
  files: ProjectConfigurationFiles,
): ParsedProjectConfiguration {
  const issueTracker = readPartIn('docs/agents/issue-tracker.md', files.issueTracker, (block) => ({
    tracker: readTracker(block),
    specStore: readSpecStore(block),
    code: readCodeStore(block),
  }));
  const triageLabels = readPartIn('docs/agents/triage-labels.md', files.triageLabels, (block) => ({
    ticketStatusNames: readTicketStatusNames(block),
    questionStatusNames: readQuestionStatusNames(block),
  }));
  const agentFactory = readPartIn('docs/agents/agent-factory.md', files.agentFactory, (block) => ({
    specApprovers: readPeople(block, 'spec-approvers', 'may approve Specs'),
    breakdownApprovers: readPeople(block, 'breakdown-approvers', 'may approve Ticket breakdowns'),
    ticketMovers: readPeople(
      block,
      'ticket-movers',
      'may move a Ticket from one Ticket status to another',
    ),
    agentFactoryVersion: block.optionalText('agent-factory-version', {
      what: 'the version of the command-line tool that the project pins',
      example: '1.4.0',
    }),
    refreshIntervalSeconds: block.optionalWholeNumber('refresh-interval-seconds', {
      what: 'the number of seconds between two refreshes of the dashboard',
      example: String(DEFAULT_REFRESH_INTERVAL_SECONDS),
      min: MIN_REFRESH_INTERVAL_SECONDS,
      max: MAX_REFRESH_INTERVAL_SECONDS,
    }),
  }));
  const drift =
    files.drift === undefined
      ? { part: {}, problems: [] }
      : readPartIn('docs/agents/drift.md', files.drift, (block) => ({
          drift: readDrift(block),
        }));
  return {
    configuration: withoutMissing({
      ...issueTracker.part,
      ...triageLabels.part,
      ...agentFactory.part,
      ...drift.part,
    }),
    problems: [
      ...issueTracker.problems,
      ...triageLabels.problems,
      ...agentFactory.problems,
      ...drift.problems,
    ],
  };
}

/** Reads the part of the Project configuration that the block of one file carries, as far as it can be read. */
function readPartIn<Part extends object>(
  file: ConfigurationFile,
  text: string,
  readPart: (block: KeyReader) => Part,
): { part: Partial<Part>; problems: ConfigurationProblem[] } {
  const read = readConfigurationBlock(text, file);
  if ('problem' in read) {
    return { part: {}, problems: [read.problem] };
  }
  const problems = findSecretKeys(read.block.entries, file);
  const reader = keyReader({ ...read.block, path: '' }, file, (problem) => problems.push(problem));
  const part = readPart(reader);
  reader.reportUnknownKeys();
  return { part, problems: problems.sort(byPlace) };
}

function readDrift(block: KeyReader): DriftConfiguration | undefined {
  const since = block.text('drift-since', {
    what: 'the commit of the default branch after which commits are judged',
    example: '4f2a9c1',
  });
  const exemptTypes = block.optionalListOfTexts('exempt-types', {
    what: 'a commit type that needs no Ticket',
    example: 'chore',
  });
  const ignoredPaths = block.optionalListOfTexts('ignored-paths', {
    what: 'a path pattern of files that never belong to a Feature',
    example: 'docs/**',
  });
  const acceptedCommitsFile = block.optionalText('accepted-commits-file', {
    what: 'the file of the accepted commits',
    example: DEFAULT_ACCEPTED_COMMITS_FILE,
  });
  return block.whenSound({
    since,
    exemptTypes: exemptTypes ?? [...DEFAULT_EXEMPT_COMMIT_TYPES],
    ignoredPaths: ignoredPaths ?? [],
    acceptedCommitsFile: acceptedCommitsFile ?? DEFAULT_ACCEPTED_COMMITS_FILE,
  });
}

function readTracker(block: KeyReader): Tracker | undefined {
  const tracker = block.group('tracker', 'the keys that say where the Tickets are');
  const kind = tracker?.choice('kind', 'Tracker', ['jira', 'github-issues', 'local-markdown']);
  if (tracker === undefined || kind === undefined) {
    return undefined;
  }
  switch (kind) {
    case 'jira': {
      const site = tracker.text('site', {
        what: 'the address of the Jira site',
        example: 'example.atlassian.net',
      });
      const project = tracker.text('project', {
        what: 'the key of the Jira project',
        example: 'SHOP',
      });
      const epicStatuses = readEpicStatusNames(tracker);
      return tracker.whenSound(withoutMissing({ kind, site, project, epicStatuses }));
    }
    case 'github-issues':
      return tracker.whenSound({ kind, repository: tracker.text('repository', REPOSITORY) });
    case 'local-markdown': {
      const folder = tracker.text('folder', {
        what: 'the folder with one folder per Feature',
        example: '.scratch',
      });
      return tracker.whenSound({ kind, folder });
    }
  }
}

function readSpecStore(block: KeyReader): SpecStore | undefined {
  const specStore = block.group('spec-store', 'the keys that say where the Specs are');
  const kind = specStore?.choice('kind', 'Spec store', ['confluence', 'repository-files']);
  if (specStore === undefined || kind === undefined) {
    return undefined;
  }
  switch (kind) {
    case 'confluence': {
      const site = specStore.text('site', {
        what: 'the address of the Confluence site',
        example: 'example.atlassian.net',
      });
      const space = specStore.text('space', { what: 'the key of the space', example: 'SHOP' });
      const parentPage = specStore.text('parent-page', {
        what: 'the ID of the page under which the Specs are',
        example: '1001',
      });
      const requirementsPage = specStore.optionalText('requirements-page', {
        what: 'the ID of the page with the list of Requirements',
        example: '1002',
      });
      const inventoryPage = specStore.optionalText('inventory-page', {
        what: 'the title of the page with the inventory of legacy entry points',
        example: DEFAULT_INVENTORY_PAGE,
      });
      return specStore.whenSound(
        withoutMissing({ kind, site, space, parentPage, requirementsPage, inventoryPage }),
      );
    }
    case 'repository-files': {
      const folder = specStore.text('folder', {
        what: 'the folder with one markdown file per Feature',
        example: 'docs/specs',
      });
      const requirementsFile = specStore.optionalText('requirements-file', {
        what: 'the file with the list of Requirements',
        example: 'docs/requirements.md',
      });
      const inventoryFile = specStore.optionalText('inventory-file', {
        what: 'the file with the inventory of legacy entry points',
        example: DEFAULT_INVENTORY_FILE,
      });
      return specStore.whenSound(withoutMissing({ kind, folder, requirementsFile, inventoryFile }));
    }
  }
}

function readCodeStore(block: KeyReader): CodeStore | undefined {
  const code = block.group('code', 'the keys that say where the code is');
  const gitHost = code?.choice('git-host', 'git host', ['github']);
  if (code === undefined || gitHost === undefined) {
    return undefined;
  }
  const repository = code.text('repository', REPOSITORY);
  const defaultBranch = code.text('default-branch', {
    what: 'the name of the default branch',
    example: 'main',
  });
  return code.whenSound({ gitHost, repository, defaultBranch });
}

const REPOSITORY = { what: 'the repository as owner and name', example: 'acme/shop' };

function readTicketStatusNames(block: KeyReader): Record<TicketStatus, string> | undefined {
  const names = block.group(
    'ticket-statuses',
    'the name your Tracker uses for each of the eight Ticket statuses',
  );
  if (names === undefined) {
    return undefined;
  }
  const nameOf = (status: TicketStatus, example: string): string =>
    names.text(status, {
      what: `the name your Tracker uses for the Ticket status ${status}`,
      example,
    });
  return names.whenSound({
    'needs-triage': nameOf('needs-triage', 'Needs triage'),
    'needs-info': nameOf('needs-info', 'Needs info'),
    'ready-for-agent': nameOf('ready-for-agent', 'Ready for agent'),
    'ready-for-human': nameOf('ready-for-human', 'Ready for human'),
    wontfix: nameOf('wontfix', "Won't do"),
    'in-build': nameOf('in-build', 'In build'),
    'in-review': nameOf('in-review', 'In review'),
    done: nameOf('done', 'Done'),
  });
}

function readEpicStatusNames(tracker: KeyReader): EpicStatusNames | undefined {
  const names = tracker.optionalGroup(
    'epic-statuses',
    'the name Jira uses for each Epic status that carries an approval',
  );
  if (names === undefined) {
    return undefined;
  }
  const nameOf = (key: string, means: string, example: string): string =>
    names.text(key, {
      what: `the name Jira uses for the Epic status that means ${means}`,
      example,
    });
  return names.whenSound({
    specAwaitingApproval: nameOf(
      'spec-awaiting-approval',
      'the Spec awaits approval',
      'Spec awaiting approval',
    ),
    specApproved: nameOf('spec-approved', 'the Spec was approved', 'Breakdown awaiting approval'),
    breakdownApproved: nameOf('breakdown-approved', 'the breakdown was approved', 'Ready'),
    dropped: nameOf('dropped', 'a dropped Feature', 'Dropped'),
  });
}

function readQuestionStatusNames(block: KeyReader): QuestionStatusNames | undefined {
  const names = block.optionalGroup(
    'question-statuses',
    'the name your Tracker uses for each status of a Question',
  );
  if (names === undefined) {
    return undefined;
  }
  const nameOf = (key: string, example: string): string =>
    names.text(key, { what: `the name your Tracker uses for a ${key} Question`, example });
  return names.whenSound({
    open: nameOf('open', 'Open'),
    answered: nameOf('answered', 'Answered'),
    closed: nameOf('closed', 'Closed'),
  });
}

/** The people that one key of the block lists. `whatTheyMayDo` completes "the people who …". */
function readPeople(block: KeyReader, key: string, whatTheyMayDo: string): Person[] | undefined {
  return block.listOfGroups(
    key,
    {
      list: `the list of people who ${whatTheyMayDo}, each with a name and an account`,
      item: 'a person, with the keys "name", "tracker-account" and "git-host-account"',
    },
    (person): Person => {
      const name = person.text('name', {
        what: 'the name to show for the person',
        example: 'Ana Pop',
      });
      const trackerAccount = person.optionalText('tracker-account', {
        what: 'the account the person uses in the Tracker',
        example: '712020:0a1b2c3d',
      });
      const gitHostAccount = person.optionalText('git-host-account', {
        what: 'the account the person uses on the git host',
        example: 'anapop',
      });
      if (trackerAccount === undefined && gitHostAccount === undefined) {
        person.invalid(
          'configuration-person-without-account',
          'names a person without an account. Add "tracker-account", "git-host-account" or both, so that what the person does in the Tracker or on the git host can be matched to the list.',
        );
      }
      return withoutMissing({ name, trackerAccount, gitHostAccount });
    },
  );
}

/** The same object without the keys that have no value, as `exactOptionalPropertyTypes` asks for. */
function withoutMissing<Value extends object>(
  value: Value,
): { [Key in keyof Value]: Exclude<Value[Key], undefined> } {
  return Object.fromEntries(Object.entries(value).filter(([, held]) => held !== undefined)) as {
    [Key in keyof Value]: Exclude<Value[Key], undefined>;
  };
}

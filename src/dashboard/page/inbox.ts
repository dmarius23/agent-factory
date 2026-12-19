import type { ProjectConfiguration } from '../../conventions/index.js';
import type { Actor, ActorRole, Feature, ProjectSnapshot } from '../../core/index.js';
import type { ApprovalSubject } from '../operations/approval-plan.js';
import type { SignIn } from '../operations/sign-ins.js';

/** The groups of the inbox, in the order they are shown. */
const GROUPS = [
  'Spec approvers',
  'Breakdown approvers',
  'Owners',
  'Reviewers',
  'Assignees',
  'Agents',
] as const;
export type InboxGroup = (typeof GROUPS)[number];

const GROUP_OF: Record<ActorRole, InboxGroup> = {
  'spec-approver': 'Spec approvers',
  'breakdown-approver': 'Breakdown approvers',
  'feature-owner': 'Owners',
  reviewer: 'Reviewers',
  'question-assignee': 'Assignees',
  'ticket-assignee': 'Assignees',
  agent: 'Agents',
};

/** One thing that waits: what is asked, of whom, and where it can be done. */
export interface InboxItem {
  feature: string;
  role: ActorRole;
  /** What is asked, as a sentence. */
  ask: string;
  /** The people it is asked of, by name. Empty when the role names nobody. */
  people: string[];
  /** Set when the action is Approve and Request changes. */
  approval?: ApprovalSubject;
  /** The place where it can be done. */
  link: { label: string; href: string };
}

export interface Inbox {
  /** What waits for the person, first. One item for each Feature. */
  mine: InboxItem[];
  /** Everything that waits, by who acts next. Groups without items are left out. */
  groups: { label: InboxGroup; items: InboxItem[] }[];
  /** How many Features wait on people and how many on agents. */
  waiting: { people: number; agents: number };
}

/** The accounts the person is known by: the identities of their sign-ins, and what the approver lists call them. */
function accountsOf(configuration: ProjectConfiguration, signIns: readonly SignIn[]): Set<string> {
  // Accounts and names share one set: the Tracker may name an account id where a sign-in gives an
  // email, so the person listed under their sign-in is also known by the name the lists give them.
  const known = new Set<string>();
  const identities = signIns.flatMap((signIn) =>
    signIn.state === 'signed-in' && signIn.identity !== undefined
      ? [signIn.identity.toLowerCase()]
      : [],
  );
  for (const identity of identities) known.add(identity);
  const listed = [
    ...(configuration.specApprovers ?? []),
    ...(configuration.breakdownApprovers ?? []),
    ...(configuration.ticketMovers ?? []),
  ];
  for (const person of listed) {
    const accounts = [person.trackerAccount, person.gitHostAccount].flatMap((account) =>
      account === undefined ? [] : [account.toLowerCase()],
    );
    if (accounts.some((account) => identities.includes(account))) {
      for (const account of accounts) known.add(account);
      known.add(person.name.toLowerCase());
    }
  }
  return known;
}

const isMe = (actor: Actor, known: ReadonlySet<string>): boolean =>
  actor.person !== undefined &&
  (known.has(actor.person.name.toLowerCase()) ||
    (actor.person.account !== undefined && known.has(actor.person.account.toLowerCase())));

function askOf(feature: Feature, role: ActorRole): string {
  const { name } = feature;
  switch (role) {
    case 'spec-approver':
      return feature.spec === undefined
        ? `Approve the Spec of ${name}, or request changes.`
        : `Approve version ${feature.spec.version} of the Spec of ${name}, or request changes.`;
    case 'breakdown-approver':
      return `Approve the breakdown of ${name}.`;
    case 'feature-owner':
      if (feature.status === 'spec-in-progress') return `Finish the Spec of ${name}.`;
      if (feature.status === 'breakdown-awaiting-approval') {
        return `Break the Spec of ${name} into Tickets.`;
      }
      if (feature.drift) return `Clear the drift findings of ${name}.`;
      return `Move ${name} along: nobody else is named for the next step.`;
    case 'question-assignee':
      return `Answer the open Questions of ${name} (${feature.openQuestions}).`;
    case 'ticket-assignee':
      return `Move the Tickets of ${name} that wait for a person.`;
    case 'reviewer':
      return `Review the open pull requests of ${name}.`;
    case 'agent':
      return `Agents are building the Tickets of ${name}.`;
  }
}

function linkOf(feature: Feature, role: ActorRole): InboxItem['link'] {
  if (role === 'reviewer') {
    const pullRequest = feature.tickets.find(
      (ticket) => ticket.status === 'in-review' && ticket.pullRequest !== undefined,
    )?.pullRequest;
    if (pullRequest !== undefined)
      return { label: 'Open the pull request', href: pullRequest.link };
  }
  if (role === 'question-assignee') {
    const question = feature.questions.find((q) => q.open);
    if (question !== undefined) return { label: 'Open the Question', href: question.link };
  }
  if (role === 'ticket-assignee') {
    const ticket = feature.tickets.find((t) =>
      ['ready-for-human', 'needs-triage', 'needs-info'].includes(t.status),
    );
    if (ticket !== undefined) return { label: 'Open the Ticket', href: ticket.link };
  }
  if (role === 'spec-approver' && feature.spec !== undefined) {
    return { label: 'Open the Spec', href: feature.spec.link };
  }
  return { label: 'Open the Feature record', href: feature.link };
}

const APPROVAL: Partial<Record<ActorRole, ApprovalSubject>> = {
  'spec-approver': 'spec',
  'breakdown-approver': 'breakdown',
};

function itemOf(feature: Feature, role: ActorRole, actors: readonly Actor[]): InboxItem {
  const approval = APPROVAL[role];
  return {
    feature: feature.name,
    role,
    ask: askOf(feature, role),
    people: actors.flatMap((actor) => (actor.person === undefined ? [] : [actor.person.name])),
    ...(approval === undefined ? {} : { approval }),
    link: linkOf(feature, role),
  };
}

/**
 * What waits for whom, worked out from the who-acts-next data of the snapshot. The person is known
 * by the accounts of their sign-ins. A Blocked Feature is not listed: the Feature it waits for is.
 */
export function inboxOf(input: {
  snapshot: Pick<ProjectSnapshot, 'features' | 'waitingOn'> | { features: readonly Feature[] };
  configuration: ProjectConfiguration;
  signIns: readonly SignIn[];
}): Inbox {
  const accounts = accountsOf(input.configuration, input.signIns);
  const features = input.snapshot.features.filter(
    (feature) => feature.waitsFor.length === 0 && feature.actsNext.waitingOn !== 'nothing',
  );
  const mine: InboxItem[] = [];
  const byGroup = new Map<InboxGroup, InboxItem[]>();
  for (const feature of features) {
    const roles = [...new Set(feature.actsNext.actors.map((actor) => actor.role))];
    const mineRole = roles.find((role) =>
      feature.actsNext.actors.some((actor) => actor.role === role && isMe(actor, accounts)),
    );
    if (mineRole !== undefined) {
      mine.push(
        itemOf(
          feature,
          mineRole,
          feature.actsNext.actors.filter((actor) => actor.role === mineRole),
        ),
      );
    }
    for (const group of new Set(roles.map((role) => GROUP_OF[role]))) {
      // Question and Ticket assignees share a group: one item for each role in it.
      for (const role of roles.filter((r) => GROUP_OF[r] === group)) {
        const item = itemOf(
          feature,
          role,
          feature.actsNext.actors.filter((actor) => actor.role === role),
        );
        byGroup.set(group, [...(byGroup.get(group) ?? []), item]);
      }
    }
  }
  const people = features.filter((f) => f.actsNext.waitingOn === 'people').length;
  const agents = features.filter((f) => f.actsNext.waitingOn === 'agents').length;
  return {
    mine,
    groups: GROUPS.flatMap((label) => {
      const items = byGroup.get(label);
      return items === undefined ? [] : [{ label, items }];
    }),
    waiting: { people, agents },
  };
}

import type { Person, ProjectConfiguration } from '../../conventions/index.js';
import type { Feature } from '../../core/index.js';
import type { SignIn } from './sign-ins.js';

/** What an approval is about: the Spec of a Feature, or its breakdown into Tickets. */
export type ApprovalSubject = 'spec' | 'breakdown';

/**
 * Whether the action is offered to the person, where it would be recorded and under which name.
 * Pure, so that the page (to offer and to confirm) and the local program (to act) share it. The
 * approver check is advice: the rule in Jira and the branch protection on GitHub are the locks.
 */
export type ApprovalPlan =
  | {
      offered: true;
      subject: ApprovalSubject;
      /** The place where the store records the action, as a phrase: `Jira at example.atlassian.net, on the Epic SHOP-7`. */
      recordedIn: string;
      /** The name the store will record: the Atlassian email or the GitHub login of the sign-in. */
      as: string;
    }
  | { offered: false; reason: string };

export interface ApprovalPlanInput {
  configuration: ProjectConfiguration;
  feature: Feature;
  subject: ApprovalSubject;
  signIns: readonly SignIn[];
}

const AWAITING = {
  spec: 'spec-awaiting-approval',
  breakdown: 'breakdown-awaiting-approval',
} as const;

const NAMES = { spec: 'Spec', breakdown: 'breakdown' } as const;

/** The key of the Epic of a Feature, from the link of its record: `https://site/browse/SHOP-7`. */
export function epicKeyOf(link: string): string | undefined {
  return /\/browse\/([A-Z][A-Z0-9]*-\d+)(?:[/?#]|$)/.exec(link)?.[1];
}

/** Where the action goes: the store, the system it needs a sign-in for, and the words for the place. */
export function approvalTarget(
  configuration: ProjectConfiguration,
  feature: Feature,
  subject: ApprovalSubject,
):
  | { kind: 'pull-request' | 'jira' | 'github-issue'; system: SignIn['system']; place: string }
  | { kind: 'none'; reason: string } {
  const repository = configuration.code?.repository;
  if (subject === 'spec' && configuration.specStore?.kind === 'repository-files') {
    return repository === undefined
      ? {
          kind: 'none',
          reason:
            'The Spec is a file but the Project configuration names no code repository, so no pull request can be reviewed.',
        }
      : {
          kind: 'pull-request',
          system: 'GitHub',
          place: `GitHub, as an approving review on the pull request of ${repository} that changes the Spec`,
        };
  }
  const { tracker } = configuration;
  if (tracker?.kind === 'jira') {
    const epic = epicKeyOf(feature.link);
    return {
      kind: 'jira',
      system: 'Atlassian',
      place: `Jira at ${tracker.site}, on the Epic ${epic ?? `of ${feature.name}`}`,
    };
  }
  if (tracker?.kind === 'github-issues') {
    return {
      kind: 'github-issue',
      system: 'GitHub',
      place: `GitHub, as a label on the issue of ${feature.name} in ${tracker.repository}`,
    };
  }
  return {
    kind: 'none',
    reason:
      'The Tracker of the Project configuration has no approval action in the dashboard. Approve where the project records approvals.',
  };
}

function isListed(
  approvers: readonly Person[],
  system: SignIn['system'],
  identity: string,
): boolean {
  const same = (account: string | undefined) => account?.toLowerCase() === identity.toLowerCase();
  return approvers.some(({ trackerAccount, gitHostAccount }) =>
    same(system === 'Atlassian' ? trackerAccount : gitHostAccount),
  );
}

export function approvalPlan(input: ApprovalPlanInput): ApprovalPlan {
  const { configuration, feature, subject } = input;
  const name = NAMES[subject];
  if (feature.status !== AWAITING[subject]) {
    return { offered: false, reason: `The ${name} of ${feature.name} does not await approval.` };
  }
  const target = approvalTarget(configuration, feature, subject);
  if (target.kind === 'none') return { offered: false, reason: target.reason };
  const signIn = input.signIns.find(({ system }) => system === target.system);
  if (signIn?.state !== 'signed-in' || signIn.identity === undefined) {
    return {
      offered: false,
      reason:
        `You are not signed in to ${target.system}, so nobody can be named as the approver.` +
        (signIn?.fix === undefined ? '' : ` ${signIn.fix}`),
    };
  }
  const approvers =
    subject === 'spec' ? configuration.specApprovers : configuration.breakdownApprovers;
  // Without a list nobody can say the person is missing from it; the missing list is a problem of the configuration.
  if (approvers !== undefined && !isListed(approvers, target.system, signIn.identity)) {
    const key = subject === 'spec' ? 'spec-approvers' : 'breakdown-approvers';
    return {
      offered: false,
      reason: `${signIn.identity} is not among the ${name} approvers of the Project configuration ("${key}" in docs/agents/agent-factory.md). Ask an approver to act, or ask to be added to the list.`,
    };
  }
  return { offered: true, subject, recordedIn: target.place, as: signIn.identity };
}

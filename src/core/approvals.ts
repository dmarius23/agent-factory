import type { Person, ProjectConfiguration } from '../conventions/index.js';
import type { FeatureApprovalFacts, PersonFacts, SpecFacts } from './facts.js';

/** The approval of the Spec of a Feature, as the project snapshot shows it. */
export interface SpecApproval {
  /** Who approved the Spec. */
  by: PersonFacts;
  /** When, as ISO 8601 in UTC. */
  at: string;
  /** The version of the Spec that was approved, as the Spec store names it. */
  version: string;
  /** Whether that version is still the current one. It is not once the Spec was edited after the approval. */
  ofCurrentVersion: boolean;
  link: string;
}

/** The approval of the breakdown of a Feature into Tickets, as the project snapshot shows it. */
export interface BreakdownApproval {
  /** Who approved the breakdown. */
  by: PersonFacts;
  /** When, as ISO 8601 in UTC. */
  at: string;
  link: string;
}

/** The approvals of one Feature, worked out from the facts about its Spec and its approvals. */
export interface FeatureApprovals {
  /** Left out while the Spec was never approved. */
  specApproval?: SpecApproval;
  /** Left out while the breakdown was never approved. */
  breakdownApproval?: BreakdownApproval;
}

/**
 * An approval that was given by a person who is not among the approvers of the Project
 * configuration. The approval counts all the same: the problem is there so that it is noticed.
 */
export interface ApprovalProblem {
  /** Stable across versions, so that callers can filter and count by it. */
  code: 'spec-approver-not-listed' | 'breakdown-approver-not-listed';
  severity: 'error' | 'warning';
  /** Says what is wrong and how to fix it. */
  message: string;
  /** The link of the approval. */
  link: string;
}

/** What the approvals of one Feature are worked out from. Either fact is left out when its source has none for the Feature. */
export interface ApprovalsInput {
  /** The short name of the Feature. */
  feature: string;
  spec: SpecFacts | undefined;
  approvals: FeatureApprovalFacts | undefined;
  configuration: ProjectConfiguration;
}

/** Works out the approvals of one Feature, and the problems of the approvals it shows. */
export function approvalsOf(input: ApprovalsInput): {
  approvals: FeatureApprovals;
  problems: ApprovalProblem[];
} {
  const { feature, spec, configuration } = input;
  const specApprovals = input.approvals?.specApprovals ?? [];
  const ofCurrentVersion = specApprovals.filter((approval) => approval.version === spec?.version);
  const specApproved = latest(ofCurrentVersion) ?? latest(specApprovals);
  const breakdownApproved = latest(input.approvals?.breakdownApprovals ?? []);

  const problems: ApprovalProblem[] = [];
  if (specApproved !== undefined && !isListed(specApproved.by, configuration.specApprovers)) {
    problems.push(
      approverNotListed(
        'spec-approver-not-listed',
        'Spec',
        'spec-approvers',
        feature,
        specApproved,
      ),
    );
  }
  if (
    breakdownApproved !== undefined &&
    !isListed(breakdownApproved.by, configuration.breakdownApprovers)
  ) {
    problems.push(
      approverNotListed(
        'breakdown-approver-not-listed',
        'breakdown',
        'breakdown-approvers',
        feature,
        breakdownApproved,
      ),
    );
  }
  return {
    approvals: {
      ...(specApproved !== undefined && {
        specApproval: {
          by: { ...specApproved.by },
          at: specApproved.at,
          version: specApproved.version,
          ofCurrentVersion: specApproved.version === spec?.version,
          link: specApproved.link,
        },
      }),
      ...(breakdownApproved !== undefined && {
        breakdownApproval: {
          by: { ...breakdownApproved.by },
          at: breakdownApproved.at,
          link: breakdownApproved.link,
        },
      }),
    },
    problems,
  };
}

/** The problem of an approval of the Spec or of the breakdown whose approver the Project configuration does not list under the key. */
function approverNotListed(
  code: ApprovalProblem['code'],
  approved: 'Spec' | 'breakdown',
  key: 'spec-approvers' | 'breakdown-approvers',
  feature: string,
  approval: { by: PersonFacts; link: string },
): ApprovalProblem {
  const who = approval.by.name;
  return {
    code,
    severity: 'warning',
    message: `${who} approved the ${approved} of "${feature}" and is not among the ${approved} approvers of the Project configuration. The approval counts. Add ${who} to "${key}" in docs/agents/agent-factory.md, or ask a ${approved} approver to approve the ${approved}.`,
    link: approval.link,
  };
}

/**
 * Whether a person is among the approvers that the Project configuration lists: one of them has
 * the account, in the Tracker or on the git host. Without a list nobody can say that the person
 * is missing from it, so the person passes; that the list is missing is a problem of the Project
 * configuration itself.
 */
function isListed(person: PersonFacts, approvers: readonly Person[] | undefined): boolean {
  if (approvers === undefined) return true;
  return approvers.some(
    (approver) =>
      approver.trackerAccount === person.account || approver.gitHostAccount === person.account,
  );
}

/** The approval that was given last. Of two given at the same time, the one the source lists later. */
function latest<Approval extends { at: string }>(
  approvals: readonly Approval[],
): Approval | undefined {
  return approvals.reduce<Approval | undefined>(
    (last, approval) =>
      last === undefined || Date.parse(approval.at) >= Date.parse(last.at) ? approval : last,
    undefined,
  );
}

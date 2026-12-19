import { describe, expect, it } from 'vitest';
import type { ProjectConfiguration } from '../../conventions/index.js';
import { buildProjectSnapshot, inventProject } from '../../core/index.js';
import type { Feature } from '../../core/index.js';
import { approvalPlan } from './approval-plan.js';
import type { SignIn } from './sign-ins.js';

const ana: SignIn = { system: 'Atlassian', state: 'signed-in', identity: 'ana@example.com' };
const anaOnGitHub: SignIn = { system: 'GitHub', state: 'signed-in', identity: 'ana-pop' };

const EPICS = {
  specAwaitingApproval: 'Spec awaiting approval',
  specApproved: 'Spec approved',
  breakdownApproved: 'Breakdown approved',
  dropped: 'Dropped',
};

const jira: ProjectConfiguration = {
  tracker: { kind: 'jira', site: 'example.atlassian.net', project: 'SHOP', epicStatuses: EPICS },
  code: { gitHost: 'github', repository: 'acme/shop', defaultBranch: 'main' },
  specApprovers: [
    { name: 'Ana Pop', trackerAccount: 'ana@example.com', gitHostAccount: 'ana-pop' },
  ],
  breakdownApprovers: [{ name: 'Ion Radu', trackerAccount: 'ion@example.com' }],
};

function awaiting(spec: 'submitted' | 'approved' = 'submitted'): Feature {
  const project = inventProject().feature('payments', { title: 'Payments', spec }).build();
  const snapshot = buildProjectSnapshot({ ...project, now: new Date('2026-12-01T10:00:00Z') });
  return snapshot.features[0]!;
}

describe('approvalPlan: who may be offered the action, and where it is recorded', () => {
  it('offers Approve of a Spec that awaits approval to an approver, naming the Epic and the name', () => {
    const feature = { ...awaiting(), status: 'spec-awaiting-approval' as const };
    const plan = approvalPlan({ configuration: jira, feature, subject: 'spec', signIns: [ana] });
    expect(plan).toEqual({
      offered: true,
      subject: 'spec',
      recordedIn: expect.stringContaining('Jira at example.atlassian.net'),
      as: 'ana@example.com',
    });
  });

  it('does not offer the action to somebody who is not on the approver list, and says why', () => {
    const feature = { ...awaiting(), status: 'spec-awaiting-approval' as const };
    const plan = approvalPlan({
      configuration: jira,
      feature,
      subject: 'spec',
      signIns: [{ ...ana, identity: 'mara@example.com' }],
    });
    expect(plan).toEqual({
      offered: false,
      reason:
        'mara@example.com is not among the Spec approvers of the Project configuration ("spec-approvers" in docs/agents/agent-factory.md). Ask an approver to act, or ask to be added to the list.',
    });
  });

  it('uses the approvers of the breakdown for a breakdown', () => {
    const feature = { ...awaiting(), status: 'breakdown-awaiting-approval' as const };
    const plan = approvalPlan({
      configuration: jira,
      feature,
      subject: 'breakdown',
      signIns: [ana],
    });
    expect(plan).toMatchObject({
      offered: false,
      reason: expect.stringContaining('breakdown approvers'),
    });
  });

  it('does not offer the action when the person is not signed in, and gives the fix', () => {
    const feature = { ...awaiting(), status: 'spec-awaiting-approval' as const };
    const plan = approvalPlan({
      configuration: jira,
      feature,
      subject: 'spec',
      signIns: [{ system: 'Atlassian', state: 'not-signed-in', fix: 'Set ATLASSIAN_API_TOKEN.' }],
    });
    expect(plan).toEqual({
      offered: false,
      reason:
        'You are not signed in to Atlassian, so nobody can be named as the approver. Set ATLASSIAN_API_TOKEN.',
    });
  });

  it('does not offer the action for a Spec that does not await approval', () => {
    const feature = { ...awaiting('approved'), status: 'breakdown-awaiting-approval' as const };
    const plan = approvalPlan({ configuration: jira, feature, subject: 'spec', signIns: [ana] });
    expect(plan).toEqual({
      offered: false,
      reason: 'The Spec of payments does not await approval.',
    });
  });

  it('offers any signed-in person the action while the Project configuration lists no approvers', () => {
    const { specApprovers: _none, ...open } = jira;
    const feature = { ...awaiting(), status: 'spec-awaiting-approval' as const };
    expect(
      approvalPlan({ configuration: open, feature, subject: 'spec', signIns: [ana] }).offered,
    ).toBe(true);
  });

  it('records the approval of a Spec that is a file as a review on the pull request, under the GitHub login', () => {
    const files: ProjectConfiguration = {
      ...jira,
      specStore: { kind: 'repository-files', folder: 'specs' },
    };
    const feature = { ...awaiting(), status: 'spec-awaiting-approval' as const };
    const plan = approvalPlan({
      configuration: files,
      feature,
      subject: 'spec',
      signIns: [ana, anaOnGitHub],
    });
    expect(plan).toEqual({
      offered: true,
      subject: 'spec',
      recordedIn:
        'GitHub, as an approving review on the pull request of acme/shop that changes the Spec',
      as: 'ana-pop',
    });
  });

  it('records the approval on the issue of a Tracker that is GitHub issues', () => {
    const issues: ProjectConfiguration = {
      ...jira,
      tracker: { kind: 'github-issues', repository: 'acme/shop' },
    };
    const feature = { ...awaiting(), status: 'spec-awaiting-approval' as const };
    const plan = approvalPlan({
      configuration: issues,
      feature,
      subject: 'spec',
      signIns: [anaOnGitHub],
    });
    expect(plan).toMatchObject({
      offered: true,
      recordedIn: 'GitHub, as a label on the issue of payments in acme/shop',
    });
  });
});

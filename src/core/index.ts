export type { ApprovalProblem, BreakdownApproval, SpecApproval } from './approvals.js';
export { buildProjectSnapshot } from './build-project-snapshot.js';
export type { ProjectSnapshotInput } from './build-project-snapshot.js';
export type {
  DependencyLink,
  DependencyProblem,
  FeatureDependencies,
  UnmetDependency,
} from './dependencies.js';
export { commitIdMatches, commitIdOf } from './accepted-commits.js';
export type { AcceptedCommit, AcceptedCommitProblem } from './accepted-commits.js';
export type { SpecWithoutAreaFinding } from './drift-spec.js';
export type { DriftBaselineProblem, DriftFinding } from './drift.js';
export type { UnownedCode, UnownedCodeProblem } from './unowned-code.js';
export { driftSettingsOf } from './drift-settings.js';
export type { DriftSettings } from './drift-settings.js';
export { FEATURE_STATUS_NAMES } from './feature-status.js';
export type { FeatureStatusProblem } from './feature-status.js';
export { inventProject } from './invent-project.js';
export type {
  InventedBreakdown,
  InventedCommit,
  InventedFeature,
  InventedProject,
  InventedQuestion,
  InventedSpec,
  InventedTicket,
  ProjectBuilder,
} from './invent-project.js';
export type { InventedEntryPoint, InventedUserStory } from './invent-spec.js';
export type { InventedWork } from './invent-work.js';
export type { SameIdProblem } from './same-id.js';
export { sampleProject } from './sample-project.js';
export type {
  AcceptedCommitsFacts,
  ApprovalFacts,
  BranchFacts,
  BreakdownApprovalFacts,
  CodeFacts,
  CommitFacts,
  FeatureApprovalFacts,
  FeatureFacts,
  InventoryFacts,
  PersonFacts,
  PullRequestFacts,
  QuestionFacts,
  RequirementsListFacts,
  Sources,
  SpecApprovalFacts,
  SpecFacts,
  SpecStoreFacts,
  SourceName,
  SpecSubmissionFacts,
  TicketFacts,
  TrackerFacts,
  UnreadableSource,
  FailureReason,
} from './facts.js';
export type {
  Feature,
  FeatureStatus,
  ExemptCommit,
  Finding,
  ProjectProblem,
  ProjectSnapshot,
  Question,
  RuleProblem,
  SnapshotProblem,
  SourceReading,
  SpecSource,
  SpecSourceProblem,
  ExtractionProblem,
  Ticket,
  UnknownFeatureProblem,
} from './snapshot.js';
export { TICKET_STATUS_NAMES } from './ticket-status.js';
export type { TicketStatusProblem } from './ticket-status.js';
export type {
  Commit,
  Requirement,
  SnapshotLegacyEntryPoint,
  SnapshotUserStory,
  TicketLinks,
  TraceProblem,
} from './trace-links.js';
export { percentOf } from './coverage-counts.js';
export { readCoverage } from './coverage-types.js';
export type {
  Counts,
  CoverageFinding,
  CoverageProblem,
  EntryPointCoverage,
  FeatureCoverage,
  NoEntryPointsFinding,
  EntryPointPlace,
  EntryPointState,
  ProjectCoverage,
} from './coverage-types.js';
export { featuresWaitingFor } from './who-acts-next.js';
export type { Actor, ActorRole, NextActor } from './who-acts-next.js';

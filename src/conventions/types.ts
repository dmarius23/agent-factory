/** The kinds of artifact whose text the parser reads. */
export type ArtifactKind =
  | 'feature-record'
  | 'spec'
  | 'ticket'
  | 'question'
  | 'requirements-list'
  | 'commit-message'
  | 'branch-name'
  | 'pull-request-title';

/**
 * Where something stands in the text. Lines and columns count from 1. Columns and lengths count
 * UTF-16 code units, as JavaScript strings do.
 */
export interface Place {
  line: number;
  column: number;
  length: number;
}

/** The short name of a Feature, such as `payments`, read from the `Feature:` line of its record. */
export interface FeatureId {
  kind: 'feature';
  /** The short name. */
  id: string;
  place: Place;
}

/**
 * A Ticket ID such as `payments.T3`: the one that opens the text of a Ticket, or one cited in a
 * commit message, a branch name or a pull request title.
 */
export interface TicketId {
  kind: 'ticket';
  /** The ID in its written form, without leading zeros. */
  id: string;
  /** The short name of the Feature the Ticket belongs to. */
  feature: string;
  number: number;
  place: Place;
}

/** A Question ID such as `payments.Q2`, read from the first line of the Question. */
export interface QuestionId {
  kind: 'question';
  /** The ID in its written form, without leading zeros. */
  id: string;
  /** The short name of the Feature the Question belongs to. */
  feature: string;
  number: number;
  place: Place;
}

/** A User story of a Spec, read from a list item or a paragraph that starts with `S<n>:`. */
export interface UserStory {
  kind: 'user-story';
  /** The ID as it is written inside the Spec, such as `S3`, without leading zeros. */
  id: string;
  number: number;
  /** What follows `S<n>:` on the same line. */
  text: string;
  /** Whether the User story was removed: its line stays as `S4: (removed)` so that its number stays taken. */
  removed: boolean;
  place: Place;
}

/** A User story cited from outside its Spec, such as `payments/S3`. */
export interface UserStoryReference {
  kind: 'user-story-reference';
  /** The reference in its written form, without leading zeros. */
  id: string;
  /** The short name of the Feature whose Spec holds the User story. */
  feature: string;
  number: number;
  place: Place;
}

/** A Requirement such as `REQ-12`, declared in the requirements list. */
export interface RequirementId {
  kind: 'requirement';
  /** The ID in its written form, without leading zeros. */
  id: string;
  number: number;
  place: Place;
}

/** An ID found in the text of an artifact. */
export type ArtifactId =
  | FeatureId
  | TicketId
  | QuestionId
  | UserStory
  | UserStoryReference
  | RequirementId;

/** A User story that a `Traces to:` line of a Ticket names, such as `payments/S3`. */
export interface UserStoryTarget {
  kind: 'user-story';
  /** The reference in its written form, without leading zeros. */
  id: string;
  /** The short name of the Feature whose Spec holds the User story. */
  feature: string;
  number: number;
  place: Place;
}

/** A Requirement that a `Traces to:` line under a User story names, such as `REQ-12`. */
export interface RequirementTarget {
  kind: 'requirement';
  /** The ID in its written form, without leading zeros. */
  id: string;
  number: number;
  place: Place;
}

/** A legacy entry point that a `Traces to:` line under a User story names, such as `legacy:GET /invoices`. */
export interface LegacyEntryPointTarget {
  kind: 'legacy-entry-point';
  /** `legacy:` and the name. */
  id: string;
  /** The name of the entry point: what follows `legacy:`, up to the next comma or the end of the line. */
  name: string;
  place: Place;
}

/** What a `Traces to:` line names. */
export type TraceTarget = UserStoryTarget | RequirementTarget | LegacyEntryPointTarget;

/** A `Traces to:` line: the artifacts that the artifact it stands on traces to. */
export interface TracesToLine {
  kind: 'traces-to';
  /** In a Spec: the number of the User story the line stands under. */
  userStory?: number;
  /** The valid targets, in the order they are written. An invalid one is a problem. */
  targets: TraceTarget[];
  place: Place;
}

/** How far a Feature has to be before a Feature that depends on it can go on. */
export type Stage = 'spec-approved' | 'breakdown-approved' | 'shipped';

/** A Feature that a `Depends on:` line names, with the stage it has to reach, such as `payments@spec-approved`. */
export interface Dependency {
  /** The short name of the Feature that is waited for. */
  feature: string;
  stage: Stage;
  place: Place;
}

/** A `Depends on:` line of a Feature record: the Features that the Feature waits for. */
export interface DependsOnLine {
  kind: 'depends-on';
  /** The valid targets, in the order they are written. An invalid one is a problem. */
  targets: Dependency[];
  place: Place;
}

/** A line that links artifacts. */
export type ArtifactLine = TracesToLine | DependsOnLine;

/** Something that is wrong in the text, in a form the command-line tool and the dashboard show unchanged. */
export interface Problem {
  /** Stable across versions, so that callers can filter and count by it. */
  code: ProblemCode;
  severity: 'error' | 'warning';
  /** Says what is wrong and how to fix it. */
  message: string;
  place: Place;
}

export type ProblemCode =
  | 'feature-line-missing'
  | 'feature-short-name-invalid'
  | 'ticket-first-line-not-id'
  | 'question-first-line-not-id'
  | 'line-key-capitals'
  | 'line-key-misspelled'
  | 'line-colon-missing'
  | 'line-space-missing'
  | 'line-target-missing'
  | 'traces-to-target-invalid'
  | 'traces-to-without-user-story'
  | 'depends-on-target-invalid'
  | 'depends-on-stage-unknown'
  | 'depends-on-self'
  | 'ticket-id-lower-case-t'
  | 'ticket-id-capital-in-feature'
  | 'ticket-id-number-zero'
  | 'ticket-id-feature-too-long';

export interface ParsedArtifact {
  ids: ArtifactId[];
  lines: ArtifactLine[];
  problems: Problem[];
}

/** The kinds of artifact that are numbered: inside their Feature, or across the project for Requirements. */
export type NumberedKind = 'ticket' | 'question' | 'user-story' | 'requirement';

/** The text of an artifact, as the readers get it. */
export interface ArtifactText {
  /** The text as it was passed in. */
  written: string;
  /**
   * The text in which IDs are looked for: for an artifact written in markdown, the text with its
   * code blanked out; otherwise the text as written. Every character keeps its position.
   */
  readable: string;
}

/** What one reader finds in the text of an artifact. */
export type ArtifactFindings = Partial<ParsedArtifact>;

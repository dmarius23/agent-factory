/** The kinds of artifact whose text the parser reads. */
export type ArtifactKind =
  | 'feature-record'
  | 'spec'
  | 'ticket'
  | 'question'
  | 'requirements-list'
  | 'inventory'
  | 'accepted-commits'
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

/** A User story cited from outside its Spec, such as `payments/S3`, in text or by a `Traces to:` line. */
export interface UserStoryReference {
  kind: 'user-story-reference';
  /** The reference in its written form, without leading zeros. */
  id: string;
  /** The short name of the Feature whose Spec holds the User story. */
  feature: string;
  number: number;
  place: Place;
}

/** A Requirement such as `REQ-12`: declared in the requirements list, or named by a `Traces to:` line. */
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

/** A legacy entry point that a `Traces to:` line names, such as `legacy:GET /invoices`. */
export interface LegacyEntryPoint {
  kind: 'legacy-entry-point';
  /** `legacy:` and the name. */
  id: string;
  /** The name of the entry point: what follows `legacy:`, up to the next comma or the end of the line. */
  name: string;
  place: Place;
}

/**
 * What a `Traces to:` line names: on a Ticket, User stories cited from outside their Spec; under a
 * User story, Requirements and legacy entry points.
 */
export type TraceTarget = UserStoryReference | RequirementId | LegacyEntryPoint;

/** A `Traces to:` line: the artifacts that the artifact it stands on traces to. */
export interface TracesToLine {
  kind: 'traces-to';
  /** In a Spec: the number of the User story the line stands under. */
  userStory?: number;
  /** The valid targets, in the order they are written. An invalid one is a problem. */
  targets: TraceTarget[];
  place: Place;
}

/** The stage a Feature has to reach before a Feature that depends on it can go on. */
export type DependencyStage = 'spec-approved' | 'breakdown-approved' | 'shipped';

/** A Feature that a `Depends on:` line names, with the stage it has to reach, such as `payments@spec-approved`. */
export interface Dependency {
  /** The short name of the Feature that is waited for. */
  feature: string;
  stage: DependencyStage;
  place: Place;
}

/** A `Depends on:` line of a Feature record: the Features that the Feature waits for. */
export interface DependsOnLine {
  kind: 'depends-on';
  /** The valid targets, in the order they are written. An invalid one is a problem. */
  targets: Dependency[];
  place: Place;
}

/** A target of a line that another Feature registered: the text as it is written, which passed the check of the line. */
export interface RegisteredTarget {
  value: string;
  place: Place;
}

/** A line that another Feature of the extension registered with the parser, such as `Area:`. */
export interface RegisteredLine {
  kind: 'registered';
  /** The key the line was registered with. */
  key: string;
  /** In a Spec: the number of the User story the line stands under, when it stands under one. */
  userStory?: number;
  /** The valid targets, in the order they are written. An invalid one is a problem. */
  targets: RegisteredTarget[];
  place: Place;
}

/** The `Evidence:` line under a User story: where the User story came from. A pointer for the reviewer. */
export interface EvidenceLine {
  kind: 'evidence';
  /** The number of the User story the line stands under. */
  userStory: number;
  /** The files or sections of documents, as written, in the order written. */
  pieces: { value: string; place: Place }[];
  place: Place;
}

/** A Question that an `Open:` or a `Decided by:` line names, such as `payments.Q3`. */
export interface QuestionReference {
  /** The Question ID in its written form, without leading zeros. */
  id: string;
  /** The short name of the Feature the Question belongs to. */
  feature: string;
  number: number;
  place: Place;
}

/** The `Open:` line under a User story (the Question it waits for) or its `Decided by:` line (the answered Question that settled it). */
export interface QuestionLine {
  kind: 'open' | 'decided-by';
  /** The number of the User story the line stands under. */
  userStory: number;
  /** The valid targets, in the order they are written. An invalid one is a problem. */
  targets: QuestionReference[];
  place: Place;
}

/** A repository that an extracted Spec was read from. */
export interface SourceRepository {
  /** The name of the repository, such as `legacy-billing`. */
  name: string;
  /** The commit that was read, as written. */
  commit: string;
  /** The paths that were read. Empty when the line names none. */
  paths: string[];
}

/** The `Source:` line of a Spec, or the Source row of its header table: whether it was written or extracted, and from what. */
export interface SourceLine {
  kind: 'source';
  origin: 'written' | 'extracted';
  /** Each repository an extracted Spec was read from. Empty for a written Spec. */
  repositories: SourceRepository[];
  /** Each document an extracted Spec was read from, as written. Empty for a written Spec. */
  documents: string[];
  place: Place;
}

/** The `Area:` line of a Spec, or the Area row of its header table: the path patterns of the code its Feature owns. */
export interface AreaLine {
  kind: 'area';
  /** The valid patterns, in the order they are written. An invalid one is a problem. */
  patterns: { value: string; place: Place }[];
  place: Place;
}

/** One row of the inventory table: a legacy entry point, as the table writes it. */
export interface InventoryRow {
  kind: 'inventory-row';
  /** The name of the entry point as the code has it, without the spaces at its ends. */
  entryPoint: string;
  /** The Kind column as written: route, screen, batch job, report, command or other. */
  entryKind: string;
  /** The short name of the Feature it is assigned to. Empty when it is assigned to none. */
  feature: string;
  /** The reason why the new system will not have it. Empty when it is not retired. */
  retired: string;
  /** The Where in the code column as written. */
  where: string;
  place: Place;
}

/**
 * One line of the accepted-commits file: a commit that belongs to a Ticket, or that needs none.
 * Exactly one of `ticket` and `reason` is there.
 */
export interface AcceptedCommitLine {
  kind: 'accepted-commit';
  /** The commit as written: its full ID, or at least its first seven characters. */
  commit: string;
  /** The Ticket ID the commit belongs to, without leading zeros, such as `payments.T7`. */
  ticket?: string;
  /** The short name of the Feature the Ticket belongs to. There with `ticket`. */
  feature?: string;
  /** Why the commit needs no Ticket. */
  reason?: string;
  place: Place;
}

/** A line the parser reads on an artifact: a key, a colon and its targets; or a row of the inventory table. */
export type ArtifactLine =
  | TracesToLine
  | DependsOnLine
  | RegisteredLine
  | SourceLine
  | AreaLine
  | EvidenceLine
  | QuestionLine
  | InventoryRow
  | AcceptedCommitLine;

/** How a line is written: what the lines of the conventions and the registered lines have in common. */
export interface LineSyntax {
  /** The key as it has to be written, without the colon: one or more words, such as `Area` or `Decided by`. */
  key: string;
  /** The kinds of artifact the line is read on. */
  artifacts: readonly ArtifactKind[];
  /** How the value is written, for the messages of problems, such as `<folder>, <folder>`. */
  valueForm: string;
  /** What stands between two targets. With `none`, the whole value is one target. */
  separator: ',' | ';' | 'none';
}

/** How another Feature of the extension describes a line it registers with the parser. */
export interface LineDefinition extends LineSyntax {
  /**
   * Checks one target. Returns nothing when it is valid. Otherwise returns what is wrong and how
   * to fix it, as the rest of a sentence that opens with the target in quotes, such as
   * `is not a folder. Name folders of the repository.`
   *
   * Leave it out for a line whose targets are any text. The check also tells a near miss from
   * ordinary text: a key without its colon is reported only when what follows passes the check,
   * and never for a line without a check.
   */
  check?: (target: string) => string | undefined;
}

/** A parser that knows the lines of the conventions and the lines registered with it. */
export interface Parser {
  /**
   * Makes the parser read a further line. Throws when the key is not written as a key, when the
   * line names no kind of artifact, or when a line exists already whose key is the same or one
   * letter away, whatever its capitals.
   */
  registerLine: (definition: LineDefinition) => void;
  /** Turns the text of an artifact into its IDs, its lines and its problems. */
  parseArtifact: (text: string, kind: ArtifactKind) => ParsedArtifact;
}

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
  | 'line-key-emphasis'
  | 'line-colon-missing'
  | 'line-space-missing'
  | 'line-space-before-colon'
  | 'line-target-missing'
  | 'line-target-invalid'
  | 'line-on-wrong-artifact'
  | 'traces-to-target-invalid'
  | 'traces-to-without-user-story'
  | 'depends-on-target-invalid'
  | 'depends-on-stage-unknown'
  | 'depends-on-self'
  | 'source-line-unreadable'
  | 'source-extracted-without-origin'
  | 'user-story-line-without-user-story'
  | 'question-line-target-invalid'
  | 'ticket-id-lower-case-t'
  | 'ticket-id-capital-in-feature'
  | 'ticket-id-number-zero'
  | 'ticket-id-feature-too-long'
  | 'configuration-block-missing'
  | 'configuration-block-not-closed'
  | 'configuration-block-unreadable'
  | 'configuration-key-missing'
  | 'configuration-key-unknown'
  | 'configuration-key-secret'
  | 'configuration-value-wrong-kind'
  | 'configuration-value-unknown'
  | 'configuration-person-without-account'
  | 'accepted-commit-unreadable';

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

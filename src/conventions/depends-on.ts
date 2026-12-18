import { findShortName } from './feature-record.js';
import { isShortName, SHORT_NAME } from './id-forms.js';
import type { LineForm, LinkingLine, WrittenTarget } from './linking-lines.js';
import type {
  ArtifactFindings,
  ArtifactText,
  Dependency,
  DependencyStage,
  DependsOnLine,
  Problem,
} from './types.js';

const STAGES: readonly DependencyStage[] = ['spec-approved', 'breakdown-approved', 'shipped'];

/** The short name of a Feature, an at sign and a stage, which is then checked against the stages. */
const FEATURE_AT_STAGE = new RegExp(`^(${SHORT_NAME})@([^@\\s]+)$`);

/** The `Depends on:` line of a Feature record. */
export const DEPENDS_ON: LineForm = {
  key: 'Depends on',
  artifacts: ['feature-record'],
  valueForm: '<short name>@<stage>, <short name>@<stage>',
  separator: ',',
  reportedWhereNotRead: false,
  looksLikeATarget: (written) => FEATURE_AT_STAGE.test(written),
  read: readDependsOn,
};

/**
 * Reads the `Depends on:` lines of a Feature record: the Features that the Feature waits for, each
 * up to a stage.
 */
function readDependsOn(found: readonly LinkingLine[], text: ArtifactText): ArtifactFindings {
  const ownShortName = findShortName(text);
  const lines: DependsOnLine[] = [];
  const problems: Problem[] = [];
  for (const line of found) {
    const targets: Dependency[] = [];
    for (const target of line.targets) {
      const read = readDependency(target, ownShortName);
      if (read.problem === undefined) {
        targets.push(read.dependency);
      } else {
        problems.push(read.problem);
      }
    }
    lines.push({ kind: 'depends-on', targets, place: line.place });
  }
  return { lines, problems };
}

function readDependency(
  { written, place }: WrittenTarget,
  ownShortName: string | undefined,
): { dependency: Dependency; problem?: never } | { problem: Problem } {
  const [, feature, stage] = FEATURE_AT_STAGE.exec(written) ?? [];
  if (feature === undefined || stage === undefined || !isShortName(feature)) {
    return {
      problem: {
        code: 'depends-on-target-invalid',
        severity: 'error',
        message: `"${written}" is not a Feature at a stage. "Depends on:" names the short name of a Feature and a stage, such as "payments@spec-approved".`,
        place,
      },
    };
  }
  if (!isStage(stage)) {
    const [first, second, third] = STAGES;
    return {
      problem: {
        code: 'depends-on-stage-unknown',
        severity: 'error',
        message: `"${stage}" is not a stage. The stages are "${first}", "${second}" and "${third}".`,
        // The stage follows the short name and the at sign, on the same line of text.
        place: { ...place, column: place.column + feature.length + 1, length: stage.length },
      },
    };
  }
  if (feature === ownShortName) {
    return {
      problem: {
        code: 'depends-on-self',
        severity: 'error',
        message: `Feature "${feature}" cannot depend on itself. Remove "${written}" from the line.`,
        place,
      },
    };
  }
  return { dependency: { feature, stage, place } };
}

function isStage(text: string): text is DependencyStage {
  return (STAGES as readonly string[]).includes(text);
}

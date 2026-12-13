import { readFeatureRecord } from './feature-record.js';
import { isShortName, SHORT_NAME } from './id-forms.js';
import { findLines } from './linking-lines.js';
import type { WrittenTarget } from './linking-lines.js';
import type {
  ArtifactFindings,
  ArtifactText,
  Dependency,
  DependsOnLine,
  Problem,
  Stage,
} from './types.js';

const STAGES: readonly Stage[] = ['spec-approved', 'breakdown-approved', 'shipped'];

/** The short name of a Feature, an at sign and a stage, which is then checked against the stages. */
const FEATURE_AT_STAGE = new RegExp(`^(${SHORT_NAME})@([^@\\s]+)$`);

/**
 * Reads the `Depends on:` lines of a Feature record: the Features that the Feature waits for, each
 * up to a stage.
 */
export function readDependsOn(text: ArtifactText): ArtifactFindings {
  const found = findLines(text, ['Depends on']);
  const ownShortName = readFeatureRecord(text).ids?.[0]?.id;
  const lines: DependsOnLine[] = [];
  const problems: Problem[] = [...found.problems];
  for (const line of found.lines) {
    const targets: Dependency[] = [];
    for (const target of line.targets) {
      const read = readDependency(target, ownShortName);
      if ('code' in read) {
        problems.push(read);
      } else {
        targets.push(read);
      }
    }
    lines.push({ kind: 'depends-on', targets, place: line.place });
  }
  return { lines, problems };
}

function readDependency(
  { written, place }: WrittenTarget,
  ownShortName: string | undefined,
): Dependency | Problem {
  const [, feature, stage] = FEATURE_AT_STAGE.exec(written) ?? [];
  if (feature === undefined || stage === undefined || !isShortName(feature)) {
    return {
      code: 'depends-on-target-invalid',
      severity: 'error',
      message: `"${written}" is not a Feature at a stage. "Depends on:" names the short name of a Feature and a stage, such as "payments@spec-approved".`,
      place,
    };
  }
  if (!isStage(stage)) {
    return {
      code: 'depends-on-stage-unknown',
      severity: 'error',
      message: `"${stage}" is not a stage. The stages are "spec-approved", "breakdown-approved" and "shipped".`,
      place: { ...place, column: place.column + feature.length + 1, length: stage.length },
    };
  }
  if (feature === ownShortName) {
    return {
      code: 'depends-on-self',
      severity: 'error',
      message: `Feature "${feature}" cannot depend on itself. Remove "${written}" from the line.`,
      place,
    };
  }
  return { feature, stage, place };
}

function isStage(text: string): text is Stage {
  return (STAGES as readonly string[]).includes(text);
}

import type { Dependency, DependencyStage } from '../conventions/index.js';
import type { FeatureStatus, RuleProblem } from './snapshot.js';

/** A dependency that is not met yet: the Feature waited for, the stage it has to reach and where it stands. */
export interface UnmetDependency {
  /** The short name of the Feature that is waited for. */
  feature: string;
  /** The stage that Feature has to reach. */
  stage: DependencyStage;
  /** The Feature status of that Feature. Unknown when the project has no such Feature. */
  status: FeatureStatus;
}

/** One `Depends on:` target of a Feature, as the dependency map draws it. */
export interface DependencyLink {
  feature: string;
  stage: DependencyStage;
  /** Met: the stage is reached. Unmet: it is not, or the Feature is unknown or Dropped. Unknown: nobody can tell. */
  met: 'met' | 'unmet' | 'unknown';
}

/** What a Feature waits for and what waits for it. */
export interface FeatureDependencies {
  /** Every dependency the record names, met or not, once for each Feature and stage, in the order the record writes them. */
  dependsOn: DependencyLink[];
  /**
   * Whether the Feature is Blocked: a dependency is not met, names an unknown or a Dropped Feature,
   * or lies in a circle. A mark beside the Feature status, which it does not replace.
   */
  blocked: boolean;
  /** The dependencies that are not met, in the order the record writes them. */
  waitsFor: UnmetDependency[];
  /**
   * The dependencies whose Feature has an Unknown Feature status, so that nobody can tell whether
   * the stage is reached. They do not Block the Feature: the mark is never set from a guess.
   */
  dependenciesUnknown: { feature: string; stage: DependencyStage }[];
  /** The short names of the Features that have an unmet dependency on this one, in the order of the Tracker. */
  waitedForBy: string[];
}

/** Something that is wrong in the dependencies of a Feature. Its artifact is the short name of the Feature. */
export type DependencyProblem = RuleProblem<
  'dependency-on-unknown-feature' | 'dependency-on-dropped-feature' | 'dependency-circle'
>;

/** What the dependencies of one Feature are worked out from. */
export interface DependencyInput {
  name: string;
  link: string;
  status: FeatureStatus;
  /** Whether the current version of its Spec is approved. */
  specApproved: boolean;
  breakdownApproved: boolean;
  /** What its `Depends on:` lines name, in order. */
  dependencies: readonly Dependency[];
}

/** What a Feature without any dependency has: nothing is waited for, and nothing waits for it. */
export function noDependencies(): FeatureDependencies {
  return { blocked: false, dependsOn: [], waitsFor: [], dependenciesUnknown: [], waitedForBy: [] };
}

/** Works out, for every Feature, what it waits for and what waits for it, and the problems of the dependencies. */
export function dependenciesOf(features: readonly DependencyInput[]): {
  of: Map<string, FeatureDependencies>;
  problems: DependencyProblem[];
} {
  const byName = new Map(features.map((feature) => [feature.name, feature]));
  const problems: DependencyProblem[] = [];
  const blockedByProblem = new Set<string>();
  const of = new Map<string, FeatureDependencies>();
  const edges = new Map<string, string[]>();

  for (const feature of features) {
    const waitsFor: UnmetDependency[] = [];
    const dependenciesUnknown: FeatureDependencies['dependenciesUnknown'] = [];
    const known: string[] = [];
    const dependsOn: DependencyLink[] = [];
    if (feature.status !== 'dropped') {
      for (const { feature: name, stage } of feature.dependencies) {
        const waited = byName.get(name);
        if (waited === undefined || waited.status === 'dropped') {
          blockedByProblem.add(feature.name);
          problems.push(unreachable(feature, name, waited !== undefined));
        } else {
          known.push(name);
        }
        const status = waited?.status ?? 'unknown';
        if (!dependsOn.some((link) => link.feature === name && link.stage === stage)) {
          const met =
            waited !== undefined && waited.status === 'unknown'
              ? 'unknown'
              : waited !== undefined && reached(waited, stage)
                ? 'met'
                : 'unmet';
          dependsOn.push({ feature: name, stage, met });
        }
        if (waited !== undefined && waited.status === 'unknown') {
          if (!dependenciesUnknown.some((u) => u.feature === name && u.stage === stage)) {
            dependenciesUnknown.push({ feature: name, stage });
          }
        } else if (!(waited !== undefined && reached(waited, stage))) {
          if (!waitsFor.some((unmet) => unmet.feature === name && unmet.stage === stage)) {
            waitsFor.push({ feature: name, stage, status });
          }
        }
      }
    }
    edges.set(feature.name, known);
    of.set(feature.name, {
      blocked: false,
      dependsOn,
      waitsFor,
      dependenciesUnknown,
      waitedForBy: [],
    });
  }

  for (const circle of circlesOf(
    features.map(({ name }) => name),
    edges,
  )) {
    const first = byName.get(circle[0] as string) as DependencyInput;
    problems.push({
      code: 'dependency-circle',
      severity: 'error',
      artifact: first.name,
      message: `Features ${listOf(circle)} depend on each other in a circle, so none of them can go on. Remove one "Depends on:" line between them to break the circle.`,
      link: first.link,
    });
    circle.forEach((name) => blockedByProblem.add(name));
  }

  for (const feature of features) {
    const mine = of.get(feature.name) as FeatureDependencies;
    mine.blocked = mine.waitsFor.length > 0 || blockedByProblem.has(feature.name);
    for (const { feature: waited } of mine.waitsFor) {
      const theirs = of.get(waited);
      if (theirs !== undefined && !theirs.waitedForBy.includes(feature.name)) {
        theirs.waitedForBy.push(feature.name);
      }
    }
  }
  return { of, problems };
}

/** Whether a Feature has reached a stage. */
function reached(feature: DependencyInput, stage: DependencyStage): boolean {
  if (stage === 'spec-approved') return feature.specApproved;
  if (stage === 'breakdown-approved') return feature.specApproved && feature.breakdownApproved;
  return feature.status === 'shipped';
}

function unreachable(
  feature: DependencyInput,
  waited: string,
  dropped: boolean,
): DependencyProblem {
  return dropped
    ? {
        code: 'dependency-on-dropped-feature',
        severity: 'error',
        artifact: feature.name,
        message: `Feature "${feature.name}" depends on "${waited}", which was dropped in the Tracker, so it will never reach the stage. Remove the "Depends on:" line for "${waited}" from the record of "${feature.name}", or depend on the Feature that replaces it.`,
        link: feature.link,
      }
    : {
        code: 'dependency-on-unknown-feature',
        severity: 'error',
        artifact: feature.name,
        message: `Feature "${feature.name}" depends on "${waited}", which is not a Feature of the project. Correct the short name in the "Depends on:" line of the record of "${feature.name}", or remove the line.`,
        link: feature.link,
      };
}

/**
 * The circles among the Features: each group of Features that can all reach each other through
 * their dependencies, in the order of the Tracker.
 */
function circlesOf(
  names: readonly string[],
  edges: ReadonlyMap<string, readonly string[]>,
): string[][] {
  const reachable = new Map<string, Set<string>>();
  for (const name of names) {
    const seen = new Set<string>();
    const pending = [...(edges.get(name) ?? [])];
    for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
      if (seen.has(next)) continue;
      seen.add(next);
      pending.push(...(edges.get(next) ?? []));
    }
    reachable.set(name, seen);
  }
  const circles: string[][] = [];
  const placed = new Set<string>();
  for (const name of names) {
    if (placed.has(name) || !reachable.get(name)?.has(name)) continue;
    const circle = names.filter(
      (other) =>
        other === name || (reachable.get(name)?.has(other) && reachable.get(other)?.has(name)),
    );
    circle.forEach((member) => placed.add(member));
    circles.push(circle);
  }
  return circles;
}

/** `"a", "b" and "c"`. */
function listOf(names: readonly string[]): string {
  const quoted = names.map((name) => `"${name}"`);
  const last = quoted.pop();
  return quoted.length === 0 ? `${last}` : `${quoted.join(', ')} and ${last}`;
}

import { parseArtifact } from '../conventions/index.js';
import type { FeatureApprovalFacts, PersonFacts, SpecFacts } from './facts.js';
import { DRIFT } from './drift.js';
import type { Actor, NextActor } from './who-acts-next.js';
import type { Finding } from './snapshot.js';

/** An approved Spec that has no `Area:` line. The content of a finding whose `by` is `drift`. */
export interface SpecWithoutAreaFinding {
  kind: 'spec-without-area';
  /** The link of the Spec. */
  spec: string;
  /** What to do to clear it. */
  clear: string;
}

/**
 * The Specs that were approved at least once. An Area counts from the first approval of its Spec,
 * and stays when the Spec is edited: the Feature then goes back to Spec awaiting approval, which
 * is not drift.
 */
export function approvedSpecs(
  specs: readonly SpecFacts[],
  approvals: readonly FeatureApprovalFacts[],
): SpecFacts[] {
  const approved = new Set(
    approvals.filter(({ specApprovals }) => specApprovals.length > 0).map(({ feature }) => feature),
  );
  return specs.filter(({ feature }) => approved.has(feature));
}

/** A finding on each Feature whose approved Spec has no `Area:` line, in the order of the Specs. */
export function specsWithoutArea(
  approved: readonly SpecFacts[],
): ({ feature: string } & Finding)[] {
  const seen = new Set<string>();
  return approved.flatMap((spec) => {
    if (seen.has(spec.feature)) return [];
    seen.add(spec.feature);
    const hasArea = parseArtifact(spec.text, 'spec').lines.some(
      (line) => line.kind === 'area' && line.patterns.length > 0,
    );
    if (hasArea) return [];
    const content: SpecWithoutAreaFinding = {
      kind: 'spec-without-area',
      spec: spec.link,
      clear: `Add an "Area:" line to the Spec of ${spec.feature}, with the path patterns of the code it owns, such as "Area: src/${spec.feature}/**".`,
    };
    return [{ feature: spec.feature, by: DRIFT, content }];
  });
}

/**
 * Who acts next on a Feature that carries a Drift mark: it counts as waiting on people, and the
 * owner of the Feature acts next on it, besides whoever acted next already. Agents do not clear
 * a finding, so they are left out.
 */
export function withDriftOwner(actsNext: NextActor, owner: PersonFacts | undefined): NextActor {
  const ownerActor: Actor =
    owner === undefined
      ? { role: 'feature-owner' }
      : { role: 'feature-owner', person: { name: owner.name, account: owner.account } };
  const kept = actsNext.actors.filter(({ role }) => role !== 'agent');
  const present = kept.some(
    ({ role, person }) => role === 'feature-owner' && person?.name === ownerActor.person?.name,
  );
  return { waitingOn: 'people', actors: present ? kept : [...kept, ownerActor] };
}

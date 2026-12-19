import { FEATURE_STATUS_NAMES } from '../../core/feature-status.js';
import type { Feature, FeatureStatus } from '../../core/index.js';
import { indexBy } from './helpers.js';

/** The columns, from left to right: the Feature statuses in the order of the pipeline. */
const COLUMNS = Object.keys(FEATURE_STATUS_NAMES) as FeatureStatus[];
/** The column after the last status holds the Features that a dependency names and the project does not have. */
const UNKNOWN_COLUMN = COLUMNS.length;
const COLUMN_WIDTH = 260;
const ROW_HEIGHT = 90;

export interface MapOptions {
  /** Keeps the Features whose short name or title has this text, in any case. */
  search: string;
  /** Keeps the Features of these Feature statuses. Empty keeps all. */
  statuses: readonly FeatureStatus[];
  hideShipped: boolean;
  /** The short name of the picked Feature. */
  pick?: string;
}

export interface MapNode {
  id: string;
  title: string;
  /** The Feature status. Unknown for a box that stands for a Feature the project does not have. */
  status: FeatureStatus;
  kind: 'feature' | 'unknown-target';
  column: number;
  position: { x: number; y: number };
  /** Lies in a circle of dependencies. */
  circle: boolean;
  picked: boolean;
  /** How many Features wait for it, through a dependency that is not met. */
  holdsUp: number;
}

export interface MapEdge {
  id: string;
  /** The Feature that waits. */
  source: string;
  /** The Feature that is waited for. */
  target: string;
  /** The stage that is needed. */
  label: string;
  met: 'met' | 'unmet' | 'unknown';
  circle: boolean;
  unknownTarget: boolean;
}

export interface DependencyMap {
  nodes: MapNode[];
  edges: MapEdge[];
  /** The Feature that holds up the most others, when any holds up one. */
  holdsUpMost?: { feature: string; holdsUp: number };
}

/** Works out the boxes and arrows of the map from the Features of the snapshot. It holds no rule of its own. */
export function dependencyMap(features: readonly Feature[], options: MapOptions): DependencyMap {
  const byName = indexBy(features, (feature) => feature.name);
  const circles = circleMembers(features);
  const allEdges: MapEdge[] = features.flatMap((feature) =>
    feature.dependsOn.map((link) => ({
      id: `${feature.name}>${link.feature}@${link.stage}`,
      source: feature.name,
      target: link.feature,
      label: link.stage,
      met: link.met,
      circle: circles.has(feature.name) && circles.get(feature.name) === circles.get(link.feature),
      unknownTarget: !byName.has(link.feature),
    })),
  );

  const text = options.search.trim().toLowerCase();
  const shown = (feature: Feature): boolean =>
    (text === '' ||
      feature.name.toLowerCase().includes(text) ||
      feature.title.toLowerCase().includes(text)) &&
    (options.statuses.length === 0 || options.statuses.includes(feature.status)) &&
    !(options.hideShipped && feature.status === 'shipped');

  let visible = new Set(features.filter(shown).map((feature) => feature.name));
  let edges = allEdges.filter(
    (edge) => visible.has(edge.source) && (visible.has(edge.target) || edge.unknownTarget),
  );

  if (options.pick !== undefined && byName.has(options.pick)) {
    const picked = options.pick;
    edges = allEdges.filter((edge) => edge.source === picked || edge.target === picked);
    visible = new Set([picked, ...edges.flatMap((edge) => [edge.source, edge.target])]);
  }

  const holdsUp = new Map<string, number>();
  for (const feature of features) {
    for (const waited of feature.waitsFor) {
      holdsUp.set(waited.feature, (holdsUp.get(waited.feature) ?? 0) + 1);
    }
  }
  const most = [...holdsUp.entries()].sort((a, b) => b[1] - a[1])[0];

  const unknownTargets = [
    ...new Set(edges.filter((edge) => edge.unknownTarget).map((edge) => edge.target)),
  ];
  const boxes: Omit<MapNode, 'position'>[] = [
    ...features
      .filter((feature) => visible.has(feature.name))
      .map((feature) => ({
        id: feature.name,
        title: feature.title,
        status: feature.status,
        kind: 'feature' as const,
        column: COLUMNS.indexOf(feature.status),
        circle: circles.has(feature.name),
        picked: feature.name === options.pick,
        holdsUp: holdsUp.get(feature.name) ?? 0,
      })),
    ...unknownTargets.map((name) => ({
      id: name,
      title: 'Not a Feature of the project',
      status: 'unknown' as const,
      kind: 'unknown-target' as const,
      column: UNKNOWN_COLUMN,
      circle: false,
      picked: false,
      holdsUp: 0,
    })),
  ];
  const rows = new Map<number, number>();
  const nodes = boxes.map((box) => {
    const row = rows.get(box.column) ?? 0;
    rows.set(box.column, row + 1);
    return { ...box, position: { x: box.column * COLUMN_WIDTH, y: row * ROW_HEIGHT } };
  });

  return {
    nodes,
    edges,
    ...(most !== undefined && { holdsUpMost: { feature: most[0], holdsUp: most[1] } }),
  };
}

/** The Features that lie in a circle, each with the number of its circle: the groups that reach each other. */
function circleMembers(features: readonly Feature[]): Map<string, number> {
  const targets = new Map(
    features.map((feature) => [feature.name, feature.dependsOn.map((link) => link.feature)]),
  );
  const reach = (from: string): Set<string> => {
    const seen = new Set<string>();
    const pending = [...(targets.get(from) ?? [])];
    for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
      if (seen.has(next)) continue;
      seen.add(next);
      pending.push(...(targets.get(next) ?? []));
    }
    return seen;
  };
  const reached = new Map(features.map((feature) => [feature.name, reach(feature.name)]));
  const members = new Map<string, number>();
  let number = 0;
  for (const { name } of features) {
    if (members.has(name) || !reached.get(name)?.has(name)) continue;
    number += 1;
    for (const other of features) {
      if (
        other.name === name ||
        (reached.get(name)?.has(other.name) && reached.get(other.name)?.has(name))
      ) {
        members.set(other.name, number);
      }
    }
  }
  return members;
}

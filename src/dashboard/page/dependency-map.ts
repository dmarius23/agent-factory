import { FEATURE_STATUS_NAMES } from '../../core/feature-status.js';
import type { Feature, FeatureStatus } from '../../core/index.js';
import { indexBy } from './helpers.js';

/** The Feature statuses in the order of the pipeline: the order of the boxes that nothing else sets apart. */
const PIPELINE = Object.keys(FEATURE_STATUS_NAMES) as FeatureStatus[];
const COLUMN_WIDTH = 280;
const ROW_HEIGHT = 130;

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
  /**
   * The column, from the left: 0 for a box that waits for no box of the map, else one more than
   * the furthest column of what it waits for. So every arrow points to the left.
   */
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
        column: 0,
        circle: circles.has(feature.name),
        picked: feature.name === options.pick,
        holdsUp: holdsUp.get(feature.name) ?? 0,
      })),
    ...unknownTargets.map((name) => ({
      id: name,
      title: 'Not a Feature of the project',
      status: 'unknown' as const,
      kind: 'unknown-target' as const,
      column: 0,
      circle: false,
      picked: false,
      holdsUp: 0,
    })),
  ];
  const nodes = layOut(boxes, edges);

  return {
    nodes,
    edges,
    ...(most !== undefined && {
      holdsUpMost: { feature: most[0], holdsUp: most[1] },
    }),
  };
}

/**
 * Places the boxes in layers, so that the arrows run one way and cross as little as can be had
 * cheaply: each box stands right of everything it waits for, and within a column the boxes are
 * ordered by where their neighbours stand (the barycentre rule), the columns centred on each other.
 */
function layOut(boxes: Omit<MapNode, 'position'>[], edges: readonly MapEdge[]): MapNode[] {
  const ids = new Set(boxes.map((box) => box.id));
  const shown = edges.filter((edge) => ids.has(edge.source) && ids.has(edge.target));
  const waitsFor = new Map<string, string[]>();
  const waitedBy = new Map<string, string[]>();
  for (const edge of shown) {
    waitsFor.set(edge.source, [...(waitsFor.get(edge.source) ?? []), edge.target]);
    waitedBy.set(edge.target, [...(waitedBy.get(edge.target) ?? []), edge.source]);
  }

  // The column: the longest chain of waiting under the box. An arrow back into a circle is not followed.
  const column = new Map<string, number>();
  const onPath = new Set<string>();
  const columnOf = (id: string): number => {
    const known = column.get(id);
    if (known !== undefined) return known;
    if (onPath.has(id)) return -1;
    onPath.add(id);
    const deepest = Math.max(-1, ...(waitsFor.get(id) ?? []).map(columnOf));
    onPath.delete(id);
    column.set(id, deepest + 1);
    return deepest + 1;
  };
  boxes.forEach((box) => columnOf(box.id));

  const byId = new Map(boxes.map((box) => [box.id, box]));
  const last = Math.max(0, ...column.values());
  const columns: string[][] = Array.from({ length: last + 1 }, () => []);
  for (const box of boxes) columns[column.get(box.id) ?? 0]!.push(box.id);
  const rank = (id: string) => {
    const box = byId.get(id)!;
    return box.kind === 'unknown-target' ? PIPELINE.length : PIPELINE.indexOf(box.status);
  };
  for (const ids of columns) {
    ids.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  }

  const row = new Map<string, number>();
  const remember = (ids: string[]) => ids.forEach((id, index) => row.set(id, index));
  columns.forEach(remember);
  const orderBy = (ids: string[], neighbours: Map<string, string[]>) => {
    const centre = (id: string): number | undefined => {
      const rows = (neighbours.get(id) ?? []).map((other) => row.get(other)!);
      return rows.length === 0 ? undefined : rows.reduce((a, b) => a + b, 0) / rows.length;
    };
    const centres = new Map(ids.map((id) => [id, centre(id) ?? row.get(id)!]));
    ids.sort(
      (a, b) => centres.get(a)! - centres.get(b)! || rank(a) - rank(b) || a.localeCompare(b),
    );
    remember(ids);
  };
  // Left to right by what each box waits for, back by what waits for it, and left to right again.
  for (let index = 1; index <= last; index += 1) orderBy(columns[index]!, waitsFor);
  for (let index = last - 1; index >= 0; index -= 1) orderBy(columns[index]!, waitedBy);
  for (let index = 1; index <= last; index += 1) orderBy(columns[index]!, waitsFor);

  const tallest = Math.max(...columns.map((ids) => ids.length));
  return boxes.map((box) => {
    const at = column.get(box.id) ?? 0;
    const offset = ((tallest - columns[at]!.length) * ROW_HEIGHT) / 2;
    return {
      ...box,
      column: at,
      position: {
        x: at * COLUMN_WIDTH,
        y: offset + row.get(box.id)! * ROW_HEIGHT,
      },
    };
  });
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

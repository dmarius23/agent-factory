import { Background, Handle, MarkerType, Position, ReactFlow } from '@xyflow/react';
import type { Edge, Node, NodeProps } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { useMemo, useState } from 'react';
import { FEATURE_STATUS_NAMES } from '../../../core/feature-status.js';
import type { FeatureStatus } from '../../../core/index.js';
import type { ViewProps } from '../address.js';
import { dependencyMap } from '../dependency-map.js';
import type { MapEdge, MapNode } from '../dependency-map.js';
import { Windowed } from '../Windowed.js';

/** The room of one line of a list under the map. */
const ROW_HEIGHT = 32;
/** Up to this many arrows, each is labelled with its stage on the map itself. */
const LABELLED_ARROWS = 8;

const STATUS_COLOURS: Record<FeatureStatus, string> = {
  'needs-info': '#ff9c38',
  'spec-in-progress': '#c9d6e5',
  'spec-awaiting-approval': '#ffd9a8',
  'breakdown-awaiting-approval': '#ffd9a8',
  ready: '#b9ece9',
  'in-build': '#00c7be',
  'in-review': '#4fa3a0',
  shipped: '#0a2f5a',
  dropped: '#ffffff',
  unknown: '#ffffff',
};

type BoxData = { box: MapNode; href: string } & Record<string, unknown>;

/** One box of the map: the Feature name, a link to its page, in the colour of its Feature status. */
function FeatureBox({ data }: NodeProps<Node<BoxData>>) {
  const { box, href } = data;
  const dark = box.status === 'shipped';
  return (
    <div
      className={`map-box${box.circle ? ' map-circle' : ''}${box.kind === 'unknown-target' ? ' map-unknown' : ''}${box.picked ? ' map-picked' : ''}`}
      style={{
        background: STATUS_COLOURS[box.status],
        color: dark ? '#fff' : undefined,
      }}
    >
      {/* What waits stands to the right of what it waits for: arrows leave a box on its left side. */}
      <Handle type="source" position={Position.Left} />
      <a href={href} style={{ color: 'inherit' }}>
        {box.id}
      </a>
      <small>
        {box.kind === 'unknown-target' ? 'Unknown Feature' : FEATURE_STATUS_NAMES[box.status]}
      </small>
      <Handle type="target" position={Position.Right} />
    </div>
  );
}
const NODE_TYPES = { feature: FeatureBox };

const MET_WORDS = {
  met: 'met',
  unmet: 'not met',
  unknown: 'not known',
} as const;

function sentence(edge: MapEdge): string {
  const met = edge.unknownTarget ? 'unknown Feature' : MET_WORDS[edge.met];
  return `${edge.source} waits for ${edge.target} at ${edge.label}: ${met}`;
}

/** The map of the Features and their dependencies. Everything shown comes from the snapshot. */
export function DependencyMapView({ answer, addressOf, query }: ViewProps) {
  const features = answer.snapshot.features;
  const [search, setSearch] = useState('');
  const [statuses, setStatuses] = useState<FeatureStatus[]>([]);
  const [hideShipped, setHideShipped] = useState(false);
  const pick = query.pick;

  const map = useMemo(
    () =>
      dependencyMap(features, {
        search,
        statuses,
        hideShipped,
        ...(pick && { pick }),
      }),
    [features, search, statuses, hideShipped, pick],
  );
  const present = [...new Set(features.map((feature) => feature.status))];
  const circles = map.nodes.filter((node) => node.circle).map((node) => node.id);
  const unknownTargets = map.nodes.filter((node) => node.kind === 'unknown-target');

  const nodes: Node<BoxData>[] = map.nodes.map((box) => ({
    id: box.id,
    type: 'feature',
    position: box.position,
    draggable: false,
    data: {
      box,
      href:
        box.kind === 'unknown-target'
          ? addressOf('map', {}, { pick: box.id })
          : addressOf('feature', { name: box.id }),
    },
  }));
  const showLabels = pick !== undefined || map.edges.length <= LABELLED_ARROWS;
  const edges: Edge[] = map.edges.map((edge) => {
    const unmet = edge.met !== 'met';
    const colour = edge.circle || edge.unknownTarget ? '#d1242f' : unmet ? '#ff9c38' : '#0a2f5a';
    return {
      id: edge.id,
      source: edge.source,
      target: edge.target,
      // Many arrows share one gap: their stages are named only when few are drawn, and always below.
      ...(showLabels && {
        label: edge.label,
        labelBgPadding: [4, 2] as [number, number],
        labelBgStyle: { fill: '#fff' },
      }),
      animated: unmet,
      style: {
        stroke: colour,
        strokeWidth: 2,
        ...(unmet && { strokeDasharray: '6 4' }),
      },
      markerEnd: { type: MarkerType.ArrowClosed, color: colour },
    };
  });

  const toggle = (status: FeatureStatus) =>
    setStatuses((now) =>
      now.includes(status) ? now.filter((s) => s !== status) : [...now, status],
    );

  return (
    <section aria-label="Dependency map">
      <h2>Dependency map</h2>
      <div className="map-controls">
        <label>
          Search the map{' '}
          <input
            type="search"
            aria-label="Search the map"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <fieldset>
          <legend>Feature status</legend>
          {present.map((status) => (
            <label key={status}>
              <input
                type="checkbox"
                checked={statuses.includes(status)}
                onChange={() => toggle(status)}
              />{' '}
              {FEATURE_STATUS_NAMES[status]}
            </label>
          ))}
        </fieldset>
        <label>
          <input
            type="checkbox"
            checked={hideShipped}
            onChange={(event) => setHideShipped(event.target.checked)}
          />{' '}
          Hide shipped Features
        </label>
        {pick !== undefined && (
          <p>
            Showing {pick} and its neighbours. <a href={addressOf('map')}>Show all Features</a>
          </p>
        )}
      </div>
      {map.holdsUpMost !== undefined && (
        <p>
          Holds up the most others: {map.holdsUpMost.feature} ({map.holdsUpMost.holdsUp})
        </p>
      )}
      {circles.length > 0 && (
        <p role="alert" aria-label="Circle of dependencies">
          Circle of dependencies: {circles.join(', ')}. Remove one "Depends on:" line to break it.
        </p>
      )}
      {unknownTargets.map((target) => (
        <p key={target.id} role="alert" aria-label="Unknown Feature">
          {target.id}, named by{' '}
          {map.edges
            .filter((edge) => edge.target === target.id)
            .map((edge) => edge.source)
            .join(', ')}
          , is not a Feature of the project.
        </p>
      ))}
      <p className="map-key">
        Each Feature stands to the right of the Features it waits for; an arrow points to what is
        waited for. A dashed arrow is a dependency that is not met yet.
        {!showLabels && ' Pick a Feature to see the stage on each of its arrows.'}
      </p>
      <div aria-label="Map of the Features" className="map-canvas" style={{ height: 480 }}>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={NODE_TYPES}
          nodesDraggable={false}
          nodesConnectable={false}
          fitView
          fitViewOptions={{ padding: 0.15, maxZoom: 1.2 }}
          onlyRenderVisibleElements
          proOptions={{ hideAttribution: true }}
        >
          <Background />
        </ReactFlow>
      </div>
      {
        <Windowed
          as="ul"
          label="Dependencies"
          items={map.edges}
          rowHeight={ROW_HEIGHT}
          maxHeight={ROW_HEIGHT * 10}
          keyOf={(edge) => edge.id}
          renderItem={(edge, style) => (
            <li style={style} className="map-row">
              {sentence(edge)}
            </li>
          )}
        />
      }
      {map.edges.length === 0 && <p>No dependency here.</p>}
      <Windowed
        as="ul"
        label="Pick a Feature"
        items={map.nodes.filter((node) => node.kind === 'feature')}
        rowHeight={ROW_HEIGHT}
        maxHeight={ROW_HEIGHT * 10}
        keyOf={(node) => node.id}
        renderItem={(node, style) => (
          <li style={style} className="map-row">
            <a href={addressOf('map', {}, { pick: node.id })}>Pick {node.id}</a>
          </li>
        )}
      />
    </section>
  );
}

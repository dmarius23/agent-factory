import type { Route } from './address.js';
import { BoardView } from './views/BoardView.js';
import { DependencyMapView } from './views/DependencyMapView.js';
import { FeaturePage } from './views/FeaturePage.js';

/**
 * The route table: one row per view. The first row is what an empty address opens. A later view
 * (the map, the inbox, the Ticket board, the problems, the settings) is one more row here and one
 * component in `views/`. The frame is drawn around every row.
 */
export const ROUTES: readonly Route[] = [
  { id: 'board', label: 'Features', pattern: '/board', inNavigation: true, view: BoardView },
  { id: 'map', label: 'Map', pattern: '/map', inNavigation: true, view: DependencyMapView },
  {
    id: 'feature',
    label: 'Feature',
    pattern: '/feature/:name',
    inNavigation: false,
    view: FeaturePage,
  },
];

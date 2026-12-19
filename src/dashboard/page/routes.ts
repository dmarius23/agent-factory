import type { Route } from './address.js';
import { BoardView } from './views/BoardView.js';
import { DependencyMapView } from './views/DependencyMapView.js';
import { InboxView } from './views/InboxView.js';
import { FeaturePage } from './views/FeaturePage.js';
import { TicketBoard } from './views/TicketBoard.js';
import { ProblemsView } from './views/ProblemsView.js';
import { SettingsView } from './views/SettingsView.js';
import { TraceabilityView } from './views/TraceabilityView.js';

/**
 * The route table: one row per view. The first row is what an empty address opens. A later view
 * (the map, the inbox, the Ticket board, the problems, the settings) is one more row here and one
 * component in `views/`. The frame is drawn around every row.
 */
export const ROUTES: readonly Route[] = [
  { id: 'board', label: 'Features', pattern: '/board', inNavigation: true, view: BoardView },
  { id: 'inbox', label: 'Inbox', pattern: '/inbox', inNavigation: true, view: InboxView },
  { id: 'map', label: 'Map', pattern: '/map', inNavigation: true, view: DependencyMapView },
  {
    id: 'tickets',
    label: 'Tickets',
    pattern: '/tickets',
    inNavigation: true,
    view: TicketBoard,
  },
  {
    id: 'feature',
    label: 'Feature',
    pattern: '/feature/:name',
    inNavigation: false,
    view: FeaturePage,
  },
  {
    id: 'problems',
    label: 'Problems',
    pattern: '/problems',
    inNavigation: true,
    view: ProblemsView,
  },
  {
    id: 'settings',
    label: 'Settings',
    pattern: '/settings',
    inNavigation: true,
    view: SettingsView,
  },
  {
    id: 'trace',
    label: 'Traceability',
    pattern: '/trace',
    inNavigation: true,
    view: TraceabilityView,
  },
];

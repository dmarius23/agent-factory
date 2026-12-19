import { createRoot } from 'react-dom/client';
import { App } from './App.js';
import { snapshotClient } from './client.js';
import './style.css';

const root = document.getElementById('root');
if (root !== null) createRoot(root).render(<App snapshot={snapshotClient(window.location)} />);

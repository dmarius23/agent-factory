import { createRoot } from 'react-dom/client';
import { App } from './App.js';
import { pageApi } from './client.js';
import './style.css';

const root = document.getElementById('root');
if (root !== null) createRoot(root).render(<App api={pageApi(window.location)} />);

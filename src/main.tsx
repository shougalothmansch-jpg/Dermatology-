import React from 'react';
import ReactDOM from 'react-dom/client';
import { HashRouter, MemoryRouter } from 'react-router-dom';
import { IN_ARTIFACT, loadCaps } from './lib/platform';
import { watchSavedTheme } from './lib/settings';
import App from './App';
import '@fontsource-variable/inter';
import '@fontsource-variable/fraunces';
import './index.css';

// Netlify adds a "Powered by" badge on free sites, pinned bottom-right above everything.
// Mark when it's present so the layout keeps a strip free for it (see --badge-h in index.css).
const markBadge = () => document.documentElement.classList.toggle('has-nl-badge', !!document.getElementById('nl-badge-frame'));
new MutationObserver(markBadge).observe(document.body, { childList: true });
markBadge();

// Ask the browser to keep IndexedDB data rather than evicting it under storage pressure.
navigator.storage?.persist?.().catch(() => {});
void loadCaps();
watchSavedTheme();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {IN_ARTIFACT ? (
      // Claude keeps the address bar for itself: pages are tracked inside the app
      <MemoryRouter>
        <App />
      </MemoryRouter>
    ) : (
      <HashRouter>
        <App />
      </HashRouter>
    )}
  </React.StrictMode>,
);

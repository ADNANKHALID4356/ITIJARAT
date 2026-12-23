import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './fonts.css';
import './index.css';
import './styles/imageProtection.css';
import { installGlobalErrorReporting } from './utils/errorReporting';

installGlobalErrorReporting();
// allow one automatic reload again later in the session (see AppErrorBoundary)
setTimeout(() => sessionStorage.removeItem('chunk-reload'), 10000);

// Render app immediately
ReactDOM.createRoot(document.getElementById('root')).render(<App />);

// Hand over from the static boot skeleton (index.html) once React has
// painted its first frame - its own skeletons take over from there.
requestAnimationFrame(() => requestAnimationFrame(() => window.__hideBootSkeleton?.()));

// Service worker (production only; it would get in the way of dev reloads).
// SW_VERSION must match VERSION in public/sw.js. Putting it in the URL means a
// stale sw.js held by Cloudflare or the browser cache is never reused: a new
// URL is a new script, so every visitor installs the current worker.
const SW_VERSION = 'v5';
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  // A visitor still controlled by an older worker may be looking at data that
  // worker cached. Reload once when the new worker takes over.
  const hadController = Boolean(navigator.serviceWorker.controller);
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloaded) return;
    reloaded = true;
    window.location.reload();
  });

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register(`/sw.js?v=${SW_VERSION}`, { updateViaCache: 'none' })
      .then((registration) => {
        setInterval(() => registration.update(), 60 * 60 * 1000); // pick up deploys in long sessions
      })
      .catch((error) => console.error('Service worker registration failed:', error));
  });
}

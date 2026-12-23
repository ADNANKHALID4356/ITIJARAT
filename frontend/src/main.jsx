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

// Phase 5: Register service worker for aggressive caching (sub-1-second repeat visits)
// Only in production to avoid interfering with development HMR and debugging
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js', { updateViaCache: 'none' })
      .then((registration) => {
        console.log('✅ Service Worker registered:', registration.scope);
        
        // Check for updates every hour
        setInterval(() => {
          registration.update();
        }, 60 * 60 * 1000);
      })
      .catch((error) => {
        console.error('❌ Service Worker registration failed:', error);
      });
  });
}

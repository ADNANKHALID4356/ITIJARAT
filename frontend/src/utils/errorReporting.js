import { getApiUrl } from '../config';

/**
 * Sends browser errors to the backend (/api/client-errors), which logs them
 * with personal data masked and can alert the team. Production only; at most
 * five reports per page load, and each distinct message once.
 */
const MAX_PER_PAGE = 5;
const sent = new Set();
// Errors we cannot fix: browser extensions, third-party tags, harmless browser notices
const IGNORE = /ResizeObserver loop|chrome-extension:|moz-extension:|safari-extension:|fbevents|gtm\.js|googletagmanager|Script error\.?$|Non-Error promise rejection|AbortError|Load failed$|NetworkError when attempting|Failed to fetch$/i;

export const reportClientError = (error, { source = 'error', componentStack } = {}) => {
  if (!import.meta.env.PROD) return;
  try {
    const message = String(error?.message || error || '').slice(0, 500);
    const stack = String(error?.stack || '').slice(0, 4000);
    if (!message || IGNORE.test(message) || IGNORE.test(stack)) return;
    if (sent.size >= MAX_PER_PAGE || sent.has(message)) return;
    sent.add(message);
    fetch(getApiUrl('client-errors'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({
        message,
        name: error?.name,
        stack,
        source,
        componentStack: componentStack ? String(componentStack).slice(0, 1500) : undefined,
        page: window.location.pathname,
      }),
    }).catch(() => {});
  } catch {
    // reporting must never cause another error
  }
};

/** Catches errors nothing else handled. Call once at startup. */
export const installGlobalErrorReporting = () => {
  window.addEventListener('error', (e) => {
    // resource load errors (images, scripts) have no error object; skip them
    if (e.error || e.message) reportClientError(e.error || new Error(e.message), { source: 'window' });
  });
  window.addEventListener('unhandledrejection', (e) => {
    const r = e.reason;
    reportClientError(r instanceof Error ? r : new Error(typeof r === 'string' ? r : 'Unhandled promise rejection'), { source: 'promise' });
  });
};

/**
 * Error monitoring without a vendor lock-in.
 *
 * reportError() always logs the error (redacted by utils/logRedaction). When
 * ERROR_WEBHOOK_URL is set (a Slack, Discord, Teams or Mattermost incoming
 * webhook, or any endpoint that accepts JSON), it also posts a short alert.
 * Repeats of the same error are sent at most once per 10 minutes, and at most
 * 30 alerts go out per hour, so a failing dependency cannot flood the channel.
 */
const { redactString } = require('../utils/logRedaction');

const REPEAT_WINDOW_MS = 10 * 60 * 1000;
const HOURLY_CAP = 30;
const lastSent = new Map();
let hourStart = Date.now();
let sentThisHour = 0;

const fingerprint = (source, message) =>
  `${source}|${String(message).slice(0, 200)}`;

const shouldSend = (key) => {
  const now = Date.now();
  if (now - hourStart > 3600e3) { hourStart = now; sentThisHour = 0; }
  if (sentThisHour >= HOURLY_CAP) return false;
  if (now - (lastSent.get(key) || 0) < REPEAT_WINDOW_MS) return false;
  if (lastSent.size > 500) lastSent.clear();
  lastSent.set(key, now);
  sentThisHour += 1;
  return true;
};

/**
 * @param {Error|string} error
 * @param {{ source?: string, method?: string, path?: string, status?: number, extra?: object }} context
 */
const reportError = (error, context = {}) => {
  const source = context.source || 'server';
  const message = error instanceof Error ? error.message : String(error);
  const stack = error instanceof Error ? error.stack : context.stack;
  const where = [context.method, context.path].filter(Boolean).join(' ');
  console.error(`🚨 [${source}]${where ? ` ${where}` : ''}${context.status ? ` ${context.status}` : ''}:`, error instanceof Error ? error : message, context.extra || '');

  const url = process.env.ERROR_WEBHOOK_URL;
  if (!url || !shouldSend(fingerprint(source, message))) return;
  const env = process.env.NODE_ENV || 'development';
  const firstFrame = String(stack || '').split('\n').slice(1, 3).map((l) => l.trim()).join(' | ');
  const text = redactString(`[International Tijarat ${env}] ${source} error${where ? ` on ${where}` : ''}: ${message}${firstFrame ? `\n${firstFrame}` : ''}`).slice(0, 1800);
  // "text" is read by Slack, Teams and Mattermost; "content" by Discord
  fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, content: text }),
    signal: AbortSignal.timeout(4000),
  }).catch(() => { /* never let alerting break the request */ });
};

/** Logs crashes and promise rejections nobody handled. An uncaught exception leaves the process unsafe, so it exits for the supervisor to restart it. */
const installProcessHandlers = () => {
  process.on('unhandledRejection', (reason) => reportError(reason instanceof Error ? reason : new Error(String(reason)), { source: 'unhandledRejection' }));
  process.on('uncaughtException', (err) => {
    reportError(err, { source: 'uncaughtException' });
    if (!process.env.VERCEL) setTimeout(() => process.exit(1), 1500).unref();
  });
};

module.exports = { reportError, installProcessHandlers };

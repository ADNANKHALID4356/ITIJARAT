/**
 * Starts the real API (node api.js) on a free port against a throwaway
 * MongoDB database, for black-box integration tests. External services are
 * switched off: emails are simulated, no Cloudflare purges, no Redis, no alerts.
 *
 * MongoDB: TEST_MONGODB_URL (default mongodb://127.0.0.1:27017).
 */
const { spawn } = require('node:child_process');
const net = require('node:net');
const path = require('node:path');
const mongoose = require('mongoose');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const freePort = () => new Promise((resolve) => {
  const s = net.createServer().listen(0, () => { const { port } = s.address(); s.close(() => resolve(port)); });
});

async function startServer() {
  const port = await freePort();
  const base = (process.env.TEST_MONGODB_URL || 'mongodb://127.0.0.1:27017').replace(/\/+$/, '');
  const uri = `${base}/it_test_${process.pid}_${Date.now()}`;
  await mongoose.connect(uri);

  const child = spawn(process.execPath, ['api.js'], {
    cwd: path.join(__dirname, '..', '..'),
    env: {
      ...process.env,
      PORT: String(port),
      MONGODB_URI: uri,
      NODE_ENV: 'test',
      VERCEL: '',
      EMAIL_USER: '', EMAIL_PASS: '',
      CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ZONE_ID: '',
      REDIS_URL: '', ERROR_WEBHOOK_URL: '', ADMIN_2FA: '',
      // generous limits: the suite makes many requests from one address
      RATE_LIMIT_PER_MINUTE: '5000', ORDER_LIMIT: '500', EMAIL_LIMIT: '500', CREDENTIAL_LIMIT: '500', ORDER_LOOKUP_LIMIT: '500',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  child.stdout.on('data', (d) => { output += d; });
  child.stderr.on('data', (d) => { output += d; });

  const url = `http://127.0.0.1:${port}`;
  for (let i = 0; ; i++) {
    if (child.exitCode !== null) throw new Error(`API exited during start:\n${output.slice(-3000)}`);
    try {
      const r = await fetch(`${url}/api/health`);
      if (r.ok) break;
    } catch { /* not listening yet */ }
    if (i > 150) { child.kill(); throw new Error(`API did not become healthy:\n${output.slice(-3000)}`); }
    await sleep(200);
  }

  return {
    url,
    api: `${url}/api`,
    db: mongoose.connection.db,
    logs: () => output,
    async stop() {
      child.kill();
      await mongoose.connection.dropDatabase().catch(() => {});
      await mongoose.disconnect();
    },
  };
}

/** fetch + JSON with a few conveniences. */
const request = (api) => async (method, pathname, { body, token, headers = {}, form } = {}) => {
  const res = await fetch(api + pathname, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: form || (body ? JSON.stringify(body) : undefined),
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = { raw: text }; }
  return { status: res.status, body: json, headers: res.headers };
};

module.exports = { startServer, request };

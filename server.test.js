'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { handleRequest } = require('./server.js');
const vercelHandler = require('./api/index.js');

function invokeRoute(url, { method = 'GET', handler = handleRequest } = {}) {
  return new Promise((resolve) => {
    let statusCode = 200;
    let headers = {};
    const req = { method, url, headers: { host: '127.0.0.1:3456' } };
    const res = {
      writeHead(code, hdrs) {
        statusCode = code;
        headers = hdrs || {};
      },
      end(body) {
        resolve({
          statusCode,
          headers,
          body: Buffer.isBuffer(body) ? body.toString('utf8') : String(body || ''),
        });
      },
    };
    handler(req, res);
  });
}

test('server routes serve health check, static assets, PWA files, and block non-static files', async () => {
  const health = await invokeRoute('/api/health');
  assert.equal(health.statusCode, 200);
  const healthJson = JSON.parse(health.body);
  assert.equal(healthJson.ok, true);
  assert.ok(Array.isArray(healthJson.providers));
  assert.equal(health.headers['Access-Control-Allow-Origin'], '*');

  const preflight = await invokeRoute('/api/quote?symbol=AAPL', { method: 'OPTIONS' });
  assert.equal(preflight.statusCode, 204);
  assert.equal(preflight.headers['Access-Control-Allow-Origin'], '*');

  const html = await invokeRoute('/');
  assert.equal(html.statusCode, 200);
  assert.match(html.body, /Stock Wishlist/);

  const manifest = await invokeRoute('/manifest.json');
  assert.equal(manifest.statusCode, 200);
  assert.equal(JSON.parse(manifest.body).display, 'standalone');

  const sw = await invokeRoute('/sw.js');
  assert.equal(sw.statusCode, 200);
  assert.equal(sw.headers['Cache-Control'], 'no-cache');

  const icon = await invokeRoute('/icon-192.png');
  assert.equal(icon.statusCode, 200);
  assert.equal(icon.headers['Content-Type'], 'image/png');

  const calc = await invokeRoute('/calculations.js');
  assert.equal(calc.statusCode, 200);

  const forbidden = await invokeRoute('/server.js');
  assert.equal(forbidden.statusCode, 404);
});

test('Vercel api handler maps __endpoint rewrites back to server routes', async () => {
  const res = await invokeRoute('/api/index.js?__endpoint=health', { handler: vercelHandler });
  assert.equal(res.statusCode, 200);
  assert.equal(JSON.parse(res.body).ok, true);
});

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { Readable } = require('node:stream');
const handler = require('../api/leads.js');

const original = { fetch: global.fetch, env: { ...process.env } };
after(() => {
  global.fetch = original.fetch;
  for (const key of ['VERCEL_ENV', 'AURELIS_AI_URL', 'AURELIS_WEBSITE_INGEST_SECRET']) {
    if (original.env[key] === undefined) delete process.env[key];
    else process.env[key] = original.env[key];
  }
});

async function request(method, payload, headers = {}, preParsed = false) {
  const req = Readable.from(payload === undefined || preParsed ? [] : [Buffer.from(JSON.stringify(payload))]);
  if (preParsed) req.body = payload;
  req.method = method;
  req.headers = headers;
  req.socket = { remoteAddress: '127.0.0.1' };
  const res = {
    headers: {},
    setHeader(key, value) { this.headers[key] = value; },
    end(body) { this.body = body ? JSON.parse(body) : null; },
  };
  await handler(req, res);
  return res;
}

test('preview, development and missing Vercel environment fail closed without contacting any backend', async () => {
  let calls = 0;
  global.fetch = async () => { calls++; throw new Error('must not call upstream'); };
  process.env.AURELIS_AI_URL = 'https://production.example.invalid';
  for (const env of ['preview', 'development', '']) {
    if (env) process.env.VERCEL_ENV = env;
    else delete process.env.VERCEL_ENV;
    const response = await request('POST', { email: 'test@example.invalid' });
    assert.equal(response.statusCode, 503);
    assert.equal(response.body.integration, 'preview-disabled');
    assert.equal(response.body.ok, false);
  }
  assert.equal(calls, 0);
});

test('production proxy retains payload, idempotency and confirmed acceptance', async () => {
  process.env.VERCEL_ENV = 'production';
  process.env.AURELIS_AI_URL = 'https://unit-test.example.invalid/';
  process.env.AURELIS_WEBSITE_INGEST_SECRET = 'unit-test-only';
  const payload = { contactName: 'Test', offer: 'Aurelis Essential', consent: true };
  let sent;
  global.fetch = async (url, options) => {
    sent = { url, options };
    return { ok: true, text: async () => JSON.stringify({ ok: true, accepted: true, id: 'lead-test', duplicate: false }) };
  };
  const response = await request('POST', payload, { 'x-idempotency-key': 'test-key' });
  assert.equal(response.statusCode, 200);
  assert.equal(response.body.accepted, true);
  assert.equal(response.body.id, 'lead-test');
  assert.equal(sent.url, 'https://unit-test.example.invalid/api/inbound/website-offer');
  assert.deepEqual(JSON.parse(sent.options.body), payload);
  assert.equal(sent.options.headers['X-Idempotency-Key'], 'test-key');
  assert.equal(sent.options.headers['x-aurelis-ingest-secret'], 'unit-test-only');
});

test('production proxy returns an error rather than confirming failed delivery', async () => {
  process.env.VERCEL_ENV = 'production';
  global.fetch = async () => ({ ok: false, status: 503, text: async () => JSON.stringify({ error: 'unavailable' }) });
  const response = await request('POST', { test: true });
  assert.equal(response.statusCode, 503);
  assert.equal(response.body.ok, false);
  assert.equal(response.body.error, 'unavailable');
});

test('production accepts Vercel-parsed JSON without waiting for the request stream', async () => {
  process.env.VERCEL_ENV = 'production';
  const payload = { email: 'parsed@example.invalid', offer: 'Aurelis Essential' };
  let forwarded;
  global.fetch = async (_url, options) => {
    forwarded = JSON.parse(options.body);
    return { ok: true, text: async () => JSON.stringify({ ok: true, accepted: true, id: 'parsed-lead' }) };
  };
  const response = await request('POST', payload, { 'x-forwarded-for': 'parsed-body-test' }, true);
  assert.equal(response.statusCode, 200);
  assert.deepEqual(forwarded, payload);
  assert.equal(response.body.id, 'parsed-lead');
});

test('oversized parsed JSON is rejected without forwarding', async () => {
  process.env.VERCEL_ENV = 'production';
  let calls = 0;
  global.fetch = async () => { calls++; throw new Error('must not call upstream'); };
  const response = await request('POST', { value: 'x'.repeat(41000) }, { 'x-forwarded-for': 'large-body-test' }, true);
  assert.equal(response.statusCode, 413);
  assert.equal(calls, 0);
});

test('methods and preflight retain the original contract', async () => {
  const options = await request('OPTIONS');
  assert.equal(options.statusCode, 204);
  const get = await request('GET');
  assert.equal(get.statusCode, 405);
});

test('a malformed or unconfirmed upstream 2xx never becomes success', async () => {
  process.env.VERCEL_ENV = 'production';
  const cases = [
    '<html>temporary proxy page</html>',
    JSON.stringify({ ok: false, accepted: true, id: 'lead-test' }),
    JSON.stringify({ ok: true, accepted: 'false', id: 'lead-test' }),
    JSON.stringify({ ok: true, accepted: true, id: null }),
    JSON.stringify({ ok: true, accepted: true, id: '   ' }),
    JSON.stringify({ ok: true, accepted: true, id: '00000000-0000-4000-8000-000000000000' }),
    JSON.stringify({ ok: true, accepted: true, id: { value: 'lead' } }),
  ];
  for (const [i, body] of cases.entries()) {
    global.fetch = async () => ({ ok: true, status: 200, text: async () => body });
    const res = await request('POST', { test: true }, { 'x-forwarded-for': 'malformed-' + i });
    assert.equal(res.statusCode, 502);
    assert.equal(res.body.ok, false);
    assert.equal(res.body.integration, 'aurelis-ai-invalid-response');
  }
});

test('honeypot remains a silent non-acceptance and does not claim storage', async () => {
  process.env.VERCEL_ENV = 'production';
  global.fetch = async () => ({ ok: true, text: async () =>
    JSON.stringify({ ok: true, accepted: false, id: '00000000-0000-4000-8000-000000000000' }) });
  const res = await request('POST', { test: true }, { 'x-forwarded-for': 'honeypot-test' });
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.accepted, false);
});

test('network errors time out safely without confirmation', async () => {
  process.env.VERCEL_ENV = 'production';
  global.fetch = async (_url, options) => {
    assert.ok(options.signal instanceof AbortSignal);
    throw new Error('simulated unavailable backend');
  };
  const res = await request('POST', { test: true }, { 'x-forwarded-for': 'network-test' });
  assert.equal(res.statusCode, 502);
  assert.equal(res.body.ok, false);
  assert.equal(res.body.integration, 'aurelis-ai-unreachable');
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkKey, createKeyCheckHandler } from '../lib/validate-key.js';

const usage = { rolling: { percent: 100 }, weekly: { percent: 100 }, monthly: { percent: 100 } };

test('checks even exhausted keys on the official read-only endpoint without echoing the secret', async () => {
  const result = await checkKey(' test-key ', async (url, init) => {
    assert.equal(url, 'https://opencode.ai/inference/go/v1/usage');
    assert.equal(init.headers.Authorization, 'Bearer test-key');
    assert.equal(init.redirect, 'error');
    return Response.json({ usage, privateField: 'test-key' });
  });
  assert.deepEqual(result, { status: 200, ok: true, fingerprint: '62af8704764f', label: null });
});

test('prefers a returned account name, falls back to email and never uses the API key as a label', async () => {
  for (const [identity, label] of [
    [{ account: { name: ' Example Account ', email: 'person@example.test' } }, 'Example Account'],
    [{ user: { name: 'test-key', email: 'person@example.test' } }, 'person@example.test'],
    [{ accountName: 'bad\u202elabel', account_email: 'other@example.test' }, 'other@example.test'],
    [{ name: 'prefix-test-key', email: 'test-key@example.test' }, null],
  ]) {
    const result = await checkKey('test-key', async () => Response.json({ usage, ...identity }));
    assert.equal(result.label, label);
  }
});

test('rejects malformed input without a network request', async () => {
  const never = () => assert.fail('unexpected gateway request');
  for (const input of [undefined, '', 'Bearer test-key', 'OPENCODE_API_KEY=x', '\"bad\"', 'x\nx', 'x'.repeat(513)]) {
    assert.deepEqual(await checkKey(input, never), { status: 400, code: 'invalid_format' });
  }
});

test('distinguishes authentication, rate limiting, upstream outage and bad response', async () => {
  for (const [upstream, status, code] of [[401, 422, 'invalid_key'], [403, 422, 'invalid_key'], [429, 429, 'rate_limited'], [503, 502, 'unavailable'], [200, 502, 'invalid_response']]) {
    assert.deepEqual(await checkKey('test-key', async () => Response.json({ secret: 'test-key' }, { status: upstream })), { status, code });
  }
});

test('does not read request bodies or probe without authenticated, explicit POST', async () => {
  const response = () => ({ setHeader() {}, end(body) { this.body = JSON.parse(body); } });
  const never = () => assert.fail('unexpected body read or gateway request');
  const req = { method: 'POST', headers: { 'content-type': 'application/json', 'x-opencode-go-key-check': '1' } };
  for (const status of [401, 403, 503]) {
    const res = response();
    await createKeyCheckHandler(() => status, never, never)(req, res);
    assert.equal(res.statusCode, status);
    assert.deepEqual(res.body, { code: 'not_allowed' });
  }
  const res = response();
  await createKeyCheckHandler(() => undefined, never, never)({ ...req, headers: {} }, res);
  assert.equal(res.statusCode, 403);
});

test('returns only verification metadata for an admitted request', async () => {
  const request = { method: 'POST', headers: { 'content-type': 'application/json', 'x-opencode-go-key-check': '1' } };
  const headers = new Map();
  const response = { setHeader: (key, value) => headers.set(key, value), end(body) { this.body = JSON.parse(body); } };
  const handler = createKeyCheckHandler(
    req => { assert.equal(req, request); return undefined; },
    async (req, limit) => { assert.equal(req, request); assert.equal(limit, 4096); return { key: 'test-key' }; },
    key => checkKey(key, async () => Response.json({ usage, name: 'test-key' }))
  );
  await handler(request, response);
  assert.equal(response.statusCode, 200);
  assert.equal(headers.get('cache-control'), 'no-store');
  assert.deepEqual(response.body, { ok: true, fingerprint: '62af8704764f', label: null });
});

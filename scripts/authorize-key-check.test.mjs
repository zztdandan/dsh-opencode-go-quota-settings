import { test } from 'node:test';
import assert from 'node:assert/strict';
import { authorizeKeyCheck } from '../lib/validate-key.js';

const OWNER = { principal: { kind: 'owner' } };
const OTHER = { principal: { kind: 'remote' } };

test('a carrier-admitted owner peer is enough (DSH 0.2.2+)', () => {
  assert.equal(authorizeKeyCheck(undefined, {}, OWNER), undefined);
  assert.equal(authorizeKeyCheck(undefined, {}, OTHER), 403);
  assert.equal(authorizeKeyCheck(undefined, {}, { principal: {} }), 403);
});

test('without a peer the route admits the request itself (DSH 0.2.1)', () => {
  const seen = [];
  const connection = {
    admit(request) {
      seen.push(request);
      return { kind: 'allow', peer: OWNER };
    },
  };
  const req = {
    headers: { host: '127.0.0.1:3080', cookie: 'dsh-auth-x=y' },
    method: 'POST',
    url: '/dsh-opencode-go-quota-settings/validate-key',
    socket: { destroyed: false },
  };
  assert.equal(authorizeKeyCheck(connection, req, undefined), undefined);
  assert.equal(seen.length, 1);
  // The carrier receives a ConnectionTrustRequest, never the raw IncomingMessage.
  assert.ok(seen[0].url instanceof URL);
  assert.equal(seen[0].url.pathname, '/dsh-opencode-go-quota-settings/validate-key');
  assert.equal(seen[0].transport, 'http');
  assert.equal(seen[0].method, 'POST');
  assert.deepEqual(seen[0].headers, req.headers);
});

test('a rejected or non-owner admission stays 403', () => {
  assert.equal(authorizeKeyCheck({ admit: () => ({ rejection: 401 }) }, {}, undefined), 401);
  assert.equal(authorizeKeyCheck({ admit: () => ({ kind: 'deny', status: 403 }) }, {}, undefined), 403);
  assert.equal(authorizeKeyCheck({ admit: () => ({ kind: 'allow', peer: OTHER }) }, {}, undefined), 403);
});

test('a carrier that throws answers 403, never an empty 400', () => {
  const connection = { admit() { throw new TypeError('boom'); } };
  assert.equal(authorizeKeyCheck(connection, {}, undefined), 403);
});

test('a host without the connection service answers 503', () => {
  assert.equal(authorizeKeyCheck(undefined, {}, undefined), 503);
  assert.equal(authorizeKeyCheck({}, {}, undefined), 503);
});

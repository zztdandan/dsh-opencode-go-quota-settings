import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../lib/index.js', import.meta.url), 'utf8');
const start = source.indexOf('async function inspectKey(ctx, config) {');
const end = source.indexOf('\n/**', start);
assert.ok(start >= 0 && end > start);
const factory = new Function('readModelConfig', 'readCredentialRecord', 'resolveCredentialRef', 'describeCredentialRef', 'fingerprintOf', 'nonEmptyString', 'DEFAULT_API_KEY_ENV', 'NATIVE_API_KEY_ENV', 'PI_AI_RECORD_SCOPE', 'MODEL_ROUTE', `${source.slice(start, end)}; return inspectKey;`);

function fixture(model, refs, records = {}) {
  const inspect = factory(() => model, async (_ctx, route) => records[route] ?? null,
    async (_ctx, ref) => refs[ref] ?? null, async () => ({ writable: true }),
    value => value === null ? null : 'fingerprint',
    value => typeof value === 'string' && value.length ? value : undefined,
    'OPENCODE_GO_API_KEY', 'OPENCODE_API_KEY', 'llm-pi-ai', 'opencode-go');
  return () => inspect({}, { apiKeyEnv: 'OPENCODE_GO_API_KEY', baseUrl: 'https://example.test' });
}

test('quota follows the model route when its named credential changes', async () => {
  const model = { route: 'opencode-go', profile: {}, namedRef: 'KEY_A' };
  const inspect = fixture(model, { KEY_A: 'synthetic-a', KEY_B: 'synthetic-b' });
  assert.equal((await inspect()).key, 'synthetic-a');
  model.namedRef = 'KEY_B';
  assert.equal((await inspect()).key, 'synthetic-b');
});

test('a missing named credential never falls back to another key', async () => {
  const inspect = fixture({ route: 'opencode-go', profile: {}, namedRef: 'MISSING' },
    { OPENCODE_API_KEY: 'synthetic-native' }, { 'opencode-go': 'synthetic-record' });
  assert.equal((await inspect()).key, null);
});

test('a route does not read a different provider credential record', async () => {
  const inspect = fixture({ route: 'opencode-go', profile: {} }, {}, { opencode: 'synthetic-other' });
  assert.equal((await inspect()).key, null);
});

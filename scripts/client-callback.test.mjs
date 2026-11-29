import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixture, REF, RESTORE, USAGE } from './client-test-fixture.mjs';

for (const [name, providers] of [
  ['existing route', { 'opencode-go': { apiKeyEnv: 'OLD_KEY', baseURL: 'https://example.test' } }],
  ['keyless route', { 'opencode-go': { baseURL: 'https://example.test' } }],
  ['absent route with alias', { opencode: { apiKeyEnv: 'OLD_KEY' } }],
  ['absent providers', null],
]) {
  test(`explicit Use on ${name} only binds the canonical route and refreshes`, async () => {
    const legacy = { label: 'Saved legacy key', ref: REF };
    const f = await fixture({ accounts: [legacy, RESTORE], providers });
    assert.equal(f.writes().length, 0);
    assert.ok(f.row(legacy.label));
    assert.equal(f.row(RESTORE.label), undefined);
    const use = f.button('Use', f.row(legacy.label));
    assert.equal(use.disabled, false);
    await use.onClick();
    await f.flush();
    const expected = { ...providers, 'opencode-go': { ...providers?.['opencode-go'], apiKeyEnv: REF } };
    assert.deepEqual(f.rows[1].value.providers, expected);
    assert.deepEqual(f.rows[0].value.accounts, [legacy, RESTORE]);
    assert.equal(f.secrets.get('OLD_KEY'), 'existing-key');
    assert.equal(f.secrets.get('OPENCODE_API_KEY'), 'native-key');
    assert.deepEqual(f.writes().map(call => [call.type, call.ns]), [['mutate', 'llm-pi-ai']]);
    assert.equal(f.calls.some(call => call.url === `${USAGE}?refresh=1`), true);
    assert.equal(f.button('Use', f.row(legacy.label)), undefined);
    assert.equal(f.button('Remove from list', f.row(legacy.label)), undefined);
    assert.deepEqual(f.messages('status'), [`Current account: ${legacy.label}`, 'Switched the OpenCode Go key.']);
  });
}

test('manual use validates configured status, not the old secret again', async () => {
  const f = await fixture({ accounts: [{ label: 'Missing key', ref: 'MISSING_KEY' }] });
  await f.button('Use').onClick();
  await f.flush();
  assert.deepEqual(f.writes(), []);
  assert.equal(f.calls.some(call => call.type === 'check'), false);
  assert.deepEqual(f.messages(), ['This saved key’s credential is missing. Check DSH credentials.']);
});

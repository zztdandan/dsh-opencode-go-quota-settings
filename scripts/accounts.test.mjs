import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixture, response, VALIDATE, SECRET, FP, REF, RESTORE, NS, USAGE } from './client-test-fixture.mjs';

const legacy = { label: 'Key 1', ref: REF };

test('one explicitly labeled password form validates then stores an isolated key without switching', async () => {
  const f = await fixture({ accounts: [legacy, RESTORE] });
  assert.equal(f.all('input').length, 1);
  assert.equal(f.input().type, 'password');
  assert.equal(f.input().name, undefined, 'secret field cannot serialize into a native form submission');
  const [label] = f.all('label');
  assert.equal(label.props.children, 'OpenCode Go API Key');
  assert.equal(label.props.htmlFor, f.input().id);
  assert.equal(f.button('Validate and add').type, 'submit');
  assert.equal(f.row(RESTORE.label), undefined);
  await f.add(` ${SECRET} `);
  const request = f.calls.find(call => call.type === 'check');
  assert.equal(request.url, VALIDATE);
  assert.equal(request.options.method, 'POST');
  assert.equal(request.options.headers['Content-Type'], 'application/json');
  assert.equal(request.options.headers['X-OpenCode-Go-Key-Check'], '1');
  assert.equal(request.options.credentials, 'same-origin');
  assert.equal(request.options.redirect, 'error');
  assert.deepEqual(JSON.parse(request.options.body), { key: SECRET });
  assert.deepEqual(f.calls.filter(call => ['check', 'describe-credentials', 'store', 'mutate'].includes(call.type)).map(call => call.type), ['check', 'describe-credentials', 'store', 'mutate']);
  const [old, hidden, added] = f.rows[0].value.accounts;
  assert.deepEqual([old, hidden], [legacy, RESTORE]);
  assert.match(added.ref, /^DSH_OCG_ACCOUNT_[A-F0-9]{32}$/);
  assert.notEqual(added.ref, REF);
  assert.equal(added.fingerprint, FP);
  assert.equal(added.label, `Key 2 · ${FP}`);
  assert.equal(f.secrets.get(added.ref), SECRET);
  assert.equal(f.secrets.get(REF), 'legacy-key');
  assert.equal(f.secrets.get('OLD_KEY'), 'existing-key');
  assert.equal(f.rows[1].value.providers['opencode-go'].apiKeyEnv, 'OLD_KEY');
  assert.equal(f.writes().some(call => call.ns && call.ns !== NS), false);
  assert.equal(f.calls.some(call => call.url === `${USAGE}?refresh=1`), false);
  assert.equal(JSON.stringify(f.rows).includes(SECRET), false);
  assert.equal(JSON.stringify(f.tree).includes(SECRET), false);
  assert.equal(f.input().value, '');
  assert.match(f.messages('status')[0], /validated and saved/);
});

test('uses the label supplied by validation and works without a model namespace', async () => {
  const f = await fixture({ hasModel: false });
  f.check = async () => response({ ok: true, fingerprint: FP, label: 'Verified display label' });
  await f.add(SECRET);
  assert.equal(f.rows[0].value.accounts[0].label, 'Verified display label');
  assert.equal(f.button('Use').disabled, true);
});

test('deduplicates validated keys against stored fingerprints', async () => {
  const f = await fixture({ accounts: [{ ...legacy, fingerprint: FP }] });
  await f.add(SECRET);
  assert.equal(f.calls.filter(call => call.type === 'check').length, 1);
  assert.deepEqual(f.writes(), []);
  assert.match(f.messages()[0], /already saved/);
});

test('revalidating a known key updates its account name without replacing or switching credentials', async () => {
  const f = await fixture({ accounts: [{ ...legacy, fingerprint: FP }] });
  f.check = async () => response({ ok: true, fingerprint: FP, label: 'person@example.test' });
  await f.add(SECRET);
  assert.deepEqual(f.rows[0].value.accounts, [{ ...legacy, fingerprint: FP, label: 'person@example.test' }]);
  assert.deepEqual(f.writes().map(call => [call.type, call.ns]), [['mutate', NS]]);
  assert.ok(f.row('person@example.test'));
  await f.button('Use').onClick();
  await f.flush();
  assert.ok(f.messages('status').includes('Current account: person@example.test'));
});

async function enterAlias(f, label, value) {
  f.button('Rename', f.row(label)).onClick();
  await f.flush();
  const [editor] = f.all('input', props => props.type === 'text');
  assert.equal(editor.props.autoComplete, 'off');
  editor.props.onChange({ target: { value } });
  await f.flush();
}

async function submitAlias(f) {
  const [editor] = f.all('form', props => props.className.includes('ocgq-key-alias'));
  await editor.props.onSubmit({ preventDefault() {} });
  await f.flush();
}

test('renames the current account without validating the key or changing the active route; clearing restores the default', async () => {
  const f = await fixture({ accounts: [legacy, RESTORE], providers: { 'opencode-go': { apiKeyEnv: REF } } });
  assert.equal(f.all('input').length, 1);
  await enterAlias(f, legacy.label, '  lizirus  ');
  await submitAlias(f);
  assert.deepEqual(f.rows[0].value.accounts, [{ ...legacy, alias: 'lizirus' }, RESTORE]);
  assert.equal(f.rows[1].value.providers['opencode-go'].apiKeyEnv, REF);
  assert.ok(f.row('lizirus'));
  assert.ok(f.messages('status').includes('Current account: lizirus'));
  assert.equal(f.all('input').length, 1);
  await enterAlias(f, 'lizirus', ' ');
  await submitAlias(f);
  assert.deepEqual(f.rows[0].value.accounts, [legacy, RESTORE]);
  assert.ok(f.row(legacy.label));
  assert.deepEqual(f.writes().map(call => [call.type, call.ns]), [['mutate', NS], ['mutate', NS]]);
  assert.equal(f.calls.some(call => call.type === 'check' || call.type === 'describe-credentials'), false);
});

test('rejects a pasted API key as the alias and allows cancelling without a write', async () => {
  const f = await fixture({ accounts: [legacy] });
  await enterAlias(f, legacy.label, 'oc_sk_abcd_fixture_do_not_store');
  await submitAlias(f);
  assert.match(f.messages()[0], /without API keys/);
  assert.deepEqual(f.writes(), []);
  f.button('Cancel').onClick();
  await f.flush();
  assert.equal(f.all('input').length, 1);
  assert.ok(f.row(legacy.label));
});

test('preserves the alias when validation refreshes the default name', async () => {
  const f = await fixture({ accounts: [{ ...legacy, fingerprint: FP, alias: 'Local name' }] });
  f.check = async () => response({ ok: true, fingerprint: FP, label: 'person@example.test' });
  await f.add(SECRET);
  assert.deepEqual(f.rows[0].value.accounts, [{ ...legacy, fingerprint: FP, alias: 'Local name', label: 'person@example.test' }]);
  assert.ok(f.row('Local name'));
});

test('removing a non-active key retains its secret and hidden older rows', async () => {
  const f = await fixture({ accounts: [legacy, { ...RESTORE, ref: REF }] });
  await f.button('Remove from list').onClick();
  await f.flush();
  assert.deepEqual(f.rows[0].value.accounts, [{ ...RESTORE, ref: REF }]);
  assert.equal(f.secrets.get(REF), 'legacy-key');
  assert.equal(f.row(legacy.label), undefined);
  assert.deepEqual(f.writes().map(call => [call.type, call.ns]), [['mutate', NS]]);
});

test('reported namespaces override bundle defaults', async () => {
  const f = await fixture({ ns: 'quota-alias', modelNs: 'pi-alias', quota: { settingsNs: 'quota-alias', model: { settingsNs: 'pi-alias' } } });
  await f.add(SECRET);
  await f.button('Use').onClick();
  assert.deepEqual(f.writes().filter(call => call.type === 'mutate').map(call => call.ns), ['quota-alias', 'pi-alias']);
});

test('rejects a malformed saved index instead of overwriting it', async () => {
  const f = await fixture({ accounts: [{ ref: '../bad', label: 'broken' }] });
  await f.add(SECRET);
  assert.deepEqual(f.writes(), []);
  assert.match(f.messages()[0], /could not complete/i);
});

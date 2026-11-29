import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixture, response, SECRET, FP } from './client-test-fixture.mjs';

for (const code of ['invalid_key', 'unavailable', 'invalid_format', 'not_allowed', 'rate_limited', 'invalid_response']) {
  test(`localizes ${code} without saving or echoing the submitted key`, async () => {
    const f = await fixture();
    f.check = async () => response({ code, message: SECRET }, false);
    await f.add(SECRET);
    assert.deepEqual(f.messages(), [f.dictionaries.en[`accounts.${code}`]]);
    assert.ok(f.dictionaries.zh[`accounts.${code}`]);
    assert.deepEqual(f.writes(), []);
    assert.equal(f.input().value, '');
    assert.equal(JSON.stringify(f.tree).includes(SECRET), false);
    await f.enter('another-key');
    assert.deepEqual(f.messages(), []);
  });
}

for (const check of [
  async () => response({ ok: true, fingerprint: SECRET, label: null }),
  async () => response({ ok: true, fingerprint: FP }),
  async () => response({ ok: true, fingerprint: FP, label: null }, false),
  async () => response({ code: SECRET }, false),
  async () => ({ ok: false, json: async () => { throw new Error(SECRET); } }),
]) {
  test('invalid validation responses never persist or echo', async () => {
    const f = await fixture();
    f.check = check;
    await f.add(SECRET);
    assert.deepEqual(f.messages(), [f.dictionaries.en['accounts.invalid_response']]);
    assert.deepEqual(f.writes(), []);
    assert.equal(JSON.stringify(f.tree).includes(SECRET), false);
  });
}

test('drops a returned label containing the submitted key', async () => {
  const f = await fixture();
  f.check = async () => response({ ok: true, fingerprint: FP, label: `Echo: ${SECRET}` });
  await f.add(SECRET);
  assert.equal(f.rows[0].value.accounts[0].label, `Key 1 · ${FP}`);
  assert.equal(JSON.stringify(f.rows).includes(SECRET), false);
  assert.equal(JSON.stringify(f.tree).includes(SECRET), false);
});

test('network and persistence errors never expose thrown details', async () => {
  const f = await fixture();
  f.check = async () => { throw new Error(SECRET); };
  await f.add(SECRET);
  assert.deepEqual(f.messages(), [f.dictionaries.en['accounts.unavailable']]);
  assert.deepEqual(f.writes(), []);
  f.check = async () => response({ ok: true, fingerprint: FP, label: null });
  f.store = async () => { throw new Error(SECRET); };
  await f.add(SECRET);
  assert.deepEqual(f.messages(), [f.dictionaries.en['accounts.failed']]);
  assert.equal(f.writes().some(call => call.type === 'mutate'), false);
});

test('reports only the credential reference after a partial persistence failure', async () => {
  const f = await fixture();
  f.mutate = async () => { throw new Error(SECRET); };
  await f.add(SECRET);
  assert.match(f.messages()[0], /stored as DSH credential DSH_OCG_ACCOUNT_[A-F0-9]{32}/);
  assert.equal(JSON.stringify(f.tree).includes(SECRET), false);
  assert.equal(f.input().value, '');
  assert.deepEqual(f.rows[0].value.accounts, []);
});

test('prevents duplicate submissions and ignores validation completing after unmount', async () => {
  const f = await fixture();
  let resolve;
  f.check = () => new Promise(done => { resolve = done; });
  await f.enter(SECRET);
  const first = f.submit();
  f.submit();
  await f.flush();
  assert.equal(f.input().value, '');
  assert.equal(f.input().disabled, true);
  assert.equal(f.button('Validating…').disabled, true);
  await f.enter('replacement');
  assert.equal(f.input().value, '');
  assert.equal(f.calls.filter(call => call.type === 'check').length, 1);
  const signal = f.calls.find(call => call.type === 'check').options.signal;
  f.unmount();
  assert.equal(signal.aborted, true);
  resolve(response({ ok: true, fingerprint: FP, label: null }));
  await first;
  assert.deepEqual(f.writes(), []);
});

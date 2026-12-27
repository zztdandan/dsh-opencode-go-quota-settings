import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { webcrypto } from 'node:crypto';

const source = await readFile(new URL('../lib/client.js', import.meta.url), 'utf8');
export const NS = 'dsh-opencode-go-quota-settings';
export const VALIDATE = `/${NS}/validate-key`;
export const USAGE = `/${NS}/usage`;
export const MODELS = `/${NS}/models`;
export const SECRET = 'synthetic-go-key-do-not-log';
export const FP = '123456789abc';
export const REF = 'DSH_OCG_ACCOUNT_0123456789ABCDEF0123456789ABCDEF';
export const RESTORE = { label: 'Original automatic credential', ref: 'OPENCODE_API_KEY', restore: 'native' };
export const response = (body, ok = true) => ({ ok, json: async () => body });

function visit(node, accept, out = []) {
  if (Array.isArray(node)) for (const child of node) visit(child, accept, out);
  else if (node?.props) {
    if (accept(node)) out.push(node);
    visit(node.props.children, accept, out);
  }
  return out;
}

export async function fixture({ accounts = [], providers = { 'opencode-go': { apiKeyEnv: 'OLD_KEY', baseURL: 'https://example.test' } }, hasModel = true, ns = NS, modelNs = 'llm-pi-ai', quota, modelCatalog, onModelsSave } = {}) {
  const never = new Promise(() => {});
  const rows = [{ ns, revision: 1, value: { accounts: structuredClone(accounts) } }];
  if (hasModel) rows.push({ ns: modelNs, revision: 2, value: providers === null ? {} : { providers: structuredClone(providers) } });
  const secrets = new Map([['OLD_KEY', 'existing-key'], ['OPENCODE_API_KEY', 'native-key'], [REF, 'legacy-key']]);
  const calls = [];
  const f = {
    rows, secrets, calls,
    check: async () => response({ ok: true, fingerprint: FP, label: null }),
    async store(ref, key) { secrets.set(ref, key); return { ok: true }; },
    async mutate(namespace, ops, revision) {
      const row = rows.find(row => row.ns === namespace);
      assert.equal(row.revision, revision, 'namespace write must be revision-fenced');
      for (const op of ops) {
        let target = row.value;
        for (const part of op.path.slice(0, -1)) target = target[part];
        if (op.op === 'set') target[op.path.at(-1)] = structuredClone(op.value);
        else if (op.op === 'unset') delete target[op.path.at(-1)];
        else assert.fail(`unexpected op ${op.op}`);
      }
      row.revision++;
      return { ok: true };
    },
  };
  const credentials = {
    async describe(refs) {
      calls.push({ type: 'describe-credentials', refs });
      return { ok: true, value: Object.fromEntries(refs.map(ref => [ref, { configured: secrets.has(ref), writable: true }])) };
    },
    async set(ref, key) { calls.push({ type: 'store', ref, key }); return f.store(ref, key); },
  };
  const settings = {
    async describe() { return { ok: true, value: { namespaces: structuredClone(rows) } }; },
    async mutate(namespace, ops, revision) {
      calls.push({ type: 'mutate', ns: namespace, ops: structuredClone(ops), revision });
      return f.mutate(namespace, ops, revision);
    },
  };
  let factory, page, dictionaries, scope, cursor, managerKey, dirty = false, mounted = true;
  let pageHooks = [], managerHooks = [], effects = [];
  const react = {
    Fragment: Symbol('fragment'),
    useId() { return scope === pageHooks ? 'page-id' : 'key-id'; },
    useState(initial) {
      const slot = scope[cursor++] ??= { value: initial };
      return [slot.value, value => {
        const next = typeof value === 'function' ? value(slot.value) : value;
        if (!Object.is(slot.value, next)) { slot.value = next; dirty = true; }
      }];
    },
    useRef(current) { return scope[cursor++] ??= { current }; },
    useEffect(fn, deps) {
      const prior = scope[cursor];
      if (!prior || deps.some((value, i) => !Object.is(value, prior.deps[i]))) {
        const slot = { deps };
        scope[cursor] = slot;
        effects.push(() => { prior?.cleanup?.(); slot.cleanup = fn(); });
      }
      cursor++;
    },
  };
  const jsx = (type, props, key) => ({ type, props, key });
  const window = {
    __ModuleLoader__: { load(entry) { factory = entry.factory; } },
    confirm: () => true, setInterval: () => 1, clearInterval() {},
  };
  const document = { querySelector: () => ({}), addEventListener() {}, removeEventListener() {} };
  runInNewContext(source, {
    window, document, crypto: webcrypto, AbortController,
    fetch(url, options) {
      if (url === VALIDATE) { calls.push({ type: 'check', url, options }); return f.check(options); }
      calls.push({ type: 'fetch', url, options });
      if (url === USAGE && quota) return Promise.resolve(response({ key: quota }));
      if (modelCatalog !== null && modelCatalog !== undefined && (url === MODELS || url.startsWith(`${MODELS}?`))) {
        if (options?.method === 'POST') {
          const body = JSON.parse(options.body);
          if (onModelsSave) return Promise.resolve(onModelsSave(body));
          const row = rows.find(row => row.ns === modelNs);
          const profile = row.value.providers['opencode-go'];
          if (body.restore === true) {
            const models = modelCatalog.models.filter(model => model.type === 'chat').map(model => ({ id: model.id, name: model.name }));
            const ops = [
              { op: 'set', path: ['providers', 'opencode-go', 'api'], value: 'openai-completions' },
              { op: 'set', path: ['providers', 'opencode-go', 'baseURL'], value: 'https://opencode.ai/inference/go/openai/v1' },
              { op: 'set', path: ['providers', 'opencode-go', 'models'], value: models },
              { op: 'unset', path: ['providers', 'opencode-go', 'modelOverrides'] }
            ];
            return f.mutate(modelNs, ops, row.revision).then(() => {
              calls.push({ type: 'mutate', ns: modelNs, ops: structuredClone(ops), revision: row.revision - 1 });
              return response({ ok: true, allowList: true, modelsCount: models.length });
            });
          }
          const models = body.enabled.map(id => ({ id, name: `Model ${id}` }));
          const ops = [
            { op: 'set', path: ['providers', 'opencode-go', 'api'], value: 'openai-completions' },
            { op: 'set', path: ['providers', 'opencode-go', 'baseURL'], value: 'https://opencode.ai/inference/go/openai/v1' },
            { op: 'set', path: ['providers', 'opencode-go', 'models'], value: models },
            { op: 'unset', path: ['providers', 'opencode-go', 'modelOverrides'] }
          ];
          return f.mutate(modelNs, ops, row.revision).then(() => {
            calls.push({ type: 'mutate', ns: modelNs, ops: structuredClone(ops), revision: row.revision - 1 });
            return response({ ok: true, allowList: true, modelsCount: models.length });
          });
        }
        return Promise.resolve(response(modelCatalog));
      }
      // Quota and the model catalog can be stalled without blocking key management.
      return never;
    },
  });
  const plugin = factory(name => name === 'react' ? react : { jsx, jsxs: jsx });
  const t = (key, args) => Object.entries(args ?? {}).reduce((label, [name, value]) => label.replace(`{${name}}`, value), dictionaries.en[key] ?? key);
  plugin.apply({
    effect(fn) { fn(); },
    locale: { register(_ns, value) { dictionaries = value; }, bind() { return t; } },
    inject(names, fn) { assert.equal(names.length, 1); fn({ remote: { credentials, settings } }); },
    slots: { inject(_name, fn) { fn(); }, register(_slot, component) { page = component; } },
  });

  function render() {
    dirty = false;
    scope = pageHooks; cursor = 0;
    const tree = page({ t });
    const [manager] = visit(tree, node => node.type?.name === 'KeyManager');
    assert.ok(manager);
    if (manager.key !== managerKey) {
      for (const slot of managerHooks) slot?.cleanup?.();
      managerHooks = [];
      managerKey = manager.key;
    }
    scope = managerHooks; cursor = 0;
    manager.output = manager.type(manager.props);
    assert.equal(visit(tree, node => node.type === 'input' && node.props.type === 'password').length, 0, 'no legacy password field outside the manager');
    f.tree = manager.output;
    f.pageTree = tree;
    const nextEffects = effects;
    effects = [];
    for (const effect of nextEffects) effect();
  }
  f.flush = async () => {
    do {
      if (!mounted) return;
      if (dirty) render();
      await new Promise(resolve => setImmediate(resolve));
    } while (dirty);
  };
  f.unmount = () => {
    mounted = false;
    for (const slot of [...managerHooks, ...pageHooks]) slot?.cleanup?.();
  };
  f.all = (type, pred = () => true, tree = f.tree) => visit(tree, node => node.type === type && pred(node.props));
  f.pageAll = (type, pred = () => true, tree = f.pageTree) => visit(tree, node => node.type === type && pred(node.props));
  f.visit = visit;
  f.input = () => f.all('input')[0].props;
  f.enter = async value => { f.input().onChange({ target: { value } }); await f.flush(); };
  f.submit = () => {
    let prevented = false;
    const result = f.all('form')[0].props.onSubmit({ preventDefault() { prevented = true; } });
    assert.equal(prevented, true);
    return result;
  };
  f.add = async value => { await f.enter(value); await f.submit(); await f.flush(); };
  f.button = (label, row) => f.all('button', props => props.children === label, row)[0]?.props;
  f.row = label => f.all('div', props => props.className.includes('ocgq-saved-key'))
    .find(row => f.all('span', props => props.children === label, row).length);
  f.messages = (role = 'alert') => f.all('p', props => props.role === role).map(node => node.props.children);
  f.writes = () => calls.filter(call => call.type === 'store' || call.type === 'mutate');
  f.dictionaries = dictionaries;
  render();
  await f.flush();
  return f;
}

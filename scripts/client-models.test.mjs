import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fixture, MODELS, NS } from './client-test-fixture.mjs';
import { normalizeModel } from '../lib/model-catalog.js';

const snapshot = JSON.parse(await readFile(new URL('./fixtures/opencode-go-models-2026-12-27.json', import.meta.url), 'utf8'));
const live = snapshot.data.map(normalizeModel).filter(Boolean);
const byId = new Map(live.map(model => [model.id, model]));

const status = {
  configured: true,
  fingerprint: '123456789abc',
  settingsNs: NS,
  defaultModel: { provider: 'opencode-go', model: 'deepseek-v4.1-flash' },
  model: { route: 'opencode-go', settingsNs: 'llm-pi-ai', apiKeyEnv: 'OLD_KEY' },
  candidates: [],
  config: {
    baseUrl: 'https://opencode.ai/inference/go',
    cacheMs: 30000,
    refreshMs: 60000,
    modelsCacheMs: 300000,
    requestTimeoutMs: 20000,
    injectSessionHeader: true,
    showModels: true,
    showDiagnostics: false
  }
};

function payload(overrides = {}) {
  return {
    models: live,
    stale: true,
    staleIds: ['deepseek-v4.1-flash'],
    missingIds: ['deepseek-v4.4-missing-test'],
    counts: { total: 42, chat: 34, decision: 5, embedding: 3 },
    enabled: ['deepseek-v4.4-missing-test', 'deepseek-v4.1-flash'],
    fetchedAt: '2026-12-27T15:30:00.000Z',
    latencyMs: 123,
    ...overrides
  };
}

function textOf(node) {
  if (typeof node === 'string' || typeof node === 'number') return [String(node)];
  if (Array.isArray(node)) return node.flatMap(textOf);
  if (node && typeof node === 'object' && node.props) return textOf(node.props.children);
  return [];
}

function card(f) {
  const [node] = f.visit(f.pageTree, candidate => candidate.type?.name === 'ModelsCard');
  assert.ok(node, 'the page must render the model manager');
  const tree = node.type(node.props);
  return {
    node,
    tree,
    buttons: () => f.visit(tree, candidate => candidate.type === 'button'),
    button: label => f.visit(tree, candidate => candidate.type === 'button' && candidate.props.children === label)[0]?.props,
    rows: () => f.visit(tree, candidate => candidate.type?.name === 'ModelRow')
      .map(rowNode => ({ model: rowNode.props.model, tree: rowNode.type(rowNode.props) })),
    text: () => textOf(tree).join('\n')
  };
}

test('renders live model types, current nested prices, allowances and privacy details', async () => {
  const f = await fixture({ quota: status, modelCatalog: payload() });
  const view = card(f);
  const rows = view.rows();
  assert.equal(rows.length, 42);
  const deepseek = rows.find(row => row.model.id === 'deepseek-v4.1-flash');
  const deepseekText = textOf(deepseek.tree).join('\n');
  assert.match(deepseekText, /DeepSeek V4\.1 Flash 1214/);
  assert.match(deepseekText, /Per 1M: input \$0\.15 \/ output \$0\.6/);
  assert.match(deepseekText, /Cache read \$0\.003/);
  assert.match(deepseekText, /Monthly allowance: Go \$100 · Go Plus \$200 · Go Teams \$105/);
  assert.match(deepseekText, /Zero-data retention/);
  assert.match(deepseekText, /Peak ×2/);
  assert.match(deepseekText, /Chat Completions/);
  assert.match(deepseekText, /Context 1M/);
  assert.match(deepseekText, /Output 384K/);
  assert.match(deepseekText, /low \/ high \/ max/);
  const gpt = rows.find(row => row.model.id === 'gpt-6-luna');
  const gptText = textOf(gpt.tree).join('\n');
  assert.match(gptText, /Cache write 30m \$0\.125 \/ 12h \$0\.25/);
  assert.match(gptText, />272K input \$0\.2 \/ output \$0\.75/);
  assert.match(gptText, /Cache write 30m \$0\.25 \/ 12h \$0\.5/);
  const claude = rows.find(row => row.model.id === 'claude-haiku-5-5');
  assert.match(textOf(claude.tree).join('\n'), /Cache write \$0\.125/);
  assert.match(textOf(claude.tree).join('\n'), />100K input \$0\.5 \/ output \$2\.5/);
  assert.match(textOf(claude.tree).join('\n'), /default medium/);
  assert.match(textOf(claude.tree).join('\n'), /Messages/);
  assert.match(textOf(rows.find(row => row.model.id === 'mimo-v2.6-pro').tree).join('\n'), /Cache read \$0\.003625/);
  const grok = rows.find(row => row.model.id === 'grok-4.7');
  assert.match(textOf(grok.tree).join('\n'), /Limited regions/);
  assert.match(textOf(grok.tree).join('\n'), /Responses/);
  const iceman = rows.find(row => row.model.id === 'iceman-contributor-free');
  assert.match(textOf(iceman.tree).join('\n'), /Used for training/);
  assert.match(textOf(iceman.tree).join('\n'), /Context 1M/);
  for (const id of ['jev-1.16', 'text-embedding-3-small']) {
    const row = rows.find(item => item.model.id === id);
    assert.ok(row, `${id} should remain visible for reference`);
    const result = row.tree;
    assert.equal(result.props['data-enabled'], 'false');
    assert.equal(f.visit(result, candidate => candidate.type === 'button').length, 0, `${id} has no enable switch`);
    assert.match(textOf(result).join('\n'), /Non-chat model/);
  }
  assert.match(view.text(), /Official catalog: 42 entries — 34 chat models can be enabled; 8 decision or embedding models are shown for reference\./);
  assert.match(view.text(), /1\/34 enabled/);
  assert.match(view.text(), /The enabled list contains retired or non-chat ids: deepseek-v4\.4-missing-test\. Saving removes them from the enabled set\./);
});

test('stale metadata enables one-click sync and saving posts only the chat selection', async () => {
  const f = await fixture({ quota: status, modelCatalog: payload() });
  let view = card(f);
  const initialState = view.node.props;
  assert.equal(initialState.dirty, false);
  assert.equal(view.button('Sync latest model metadata').disabled, false);
  assert.equal(view.button('Save switches'), undefined);
  assert.equal(view.button('Enable all (official)').disabled, false);
  const post = view.button('Sync latest model metadata').onClick();
  await post;
  await f.flush();
  const sent = f.calls.filter(call => call.type === 'fetch' && call.url === MODELS && call.options?.method === 'POST').map(call => JSON.parse(call.options.body));
  assert.deepEqual(sent, [{ enabled: ['deepseek-v4.1-flash'] }]);
  const writes = f.writes().filter(call => call.type === 'mutate');
  assert.equal(writes.length, 1);
  assert.equal(writes[0].ns, 'llm-pi-ai');
  assert.deepEqual(writes[0].ops.map(op => [op.op, op.path.join('.')]), [
    ['set', 'providers.opencode-go.api'],
    ['set', 'providers.opencode-go.baseURL'],
    ['set', 'providers.opencode-go.models'],
    ['unset', 'providers.opencode-go.modelOverrides']
  ]);
  assert.equal(writes[0].ops[0].value, 'openai-completions');
  assert.equal(writes[0].ops[1].value, 'https://opencode.ai/inference/go/openai/v1');
  assert.deepEqual(writes[0].ops[2].value, [{ id: 'deepseek-v4.1-flash', name: 'Model deepseek-v4.1-flash' }]);
  view = card(f);
  const texts = textOf(view.tree).join('\n');
  assert.match(texts, /Saved: the model picker now offers 1 models\./);
});

test('toggling a new model marks the form dirty and saving sends the new id', async () => {
  const f = await fixture({ quota: status, modelCatalog: payload({ stale: false, staleIds: [], missingIds: [], enabled: ['deepseek-v4.1-flash'] }) });
  const view = card(f);
  const rows = view.rows();
  const fresh = rows.find(row => row.model.id === 'kimi-k3.2-flash').tree;
  const toggle = f.visit(fresh, candidate => candidate.type === 'button' && candidate.props.className === 'ocgq-toggle')[0];
  assert.ok(toggle);
  toggle.props.onClick();
  await f.flush();
  const dirty = card(f);
  assert.equal(dirty.node.props.dirty, true);
  assert.equal(dirty.button('Save switches').disabled, false);
  await dirty.button('Save switches').onClick();
  await f.flush();
  const sent = f.calls.filter(call => call.type === 'fetch' && call.url === MODELS && call.options?.method === 'POST').map(call => JSON.parse(call.options.body));
  assert.deepEqual(sent, [{ enabled: ['deepseek-v4.1-flash', 'kimi-k3.2-flash'] }]);
});

test('enable-all posts every current chat id and never a decision or embedding id', async () => {
  const f = await fixture({ quota: status, modelCatalog: payload({ stale: false, staleIds: [], missingIds: [], enabled: ['deepseek-v4.1-flash'] }) });
  const view = card(f);
  await view.button('Enable all (official)').onClick();
  await f.flush();
  const sent = f.calls.filter(call => call.type === 'fetch' && call.url === MODELS && call.options?.method === 'POST').map(call => JSON.parse(call.options.body));
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0], { restore: true });
  const saved = f.rows.find(row => row.ns === 'llm-pi-ai').value.providers['opencode-go'];
  assert.equal(saved.api, 'openai-completions');
  assert.equal(saved.baseURL, 'https://opencode.ai/inference/go/openai/v1');
  assert.equal(saved.models.length, 34);
  assert.ok(saved.models.every(model => model.name && !model.name.startsWith('Model ')));
  assert.ok(saved.models.some(model => model.id === 'kimi-k3.2-flash'));
  assert.ok(!saved.models.some(model => model.id === 'jev-1.16'));
  assert.ok(!saved.models.some(model => model.id === 'text-embedding-3-small'));
});

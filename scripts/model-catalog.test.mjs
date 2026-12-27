import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
	DEFAULT_GATEWAY_URL,
	LEGACY_GATEWAY_URL,
	MANAGED_MODEL_API,
	MANAGED_MODEL_BASE_URL,
	buildDshModelProfile,
	buildManagedRoute,
	normalizeModel,
	normalizeUrl,
	profileCovers
} from '../lib/model-catalog.js';

// Public GET /v1/models payload (no credentials, no account data), captured
// 2026-12-27. It is a regression fixture, not a hard-coded runtime allowlist:
// the plugin reads the live endpoint for every refresh and save.
const payload = JSON.parse(await readFile(new URL('./fixtures/opencode-go-models-2026-12-27.json', import.meta.url), 'utf8'));
const live = payload.data.map(normalizeModel).filter(Boolean);
const byId = new Map(live.map(model => [model.id, model]));
const rawById = new Map(payload.data.map(model => [model.id, model]));

test('normalizes the whole 2026-12-27 live catalog and separates model types', () => {
	assert.equal(payload.data.length, 42);
	assert.equal(live.length, 42);
	assert.deepEqual(Object.fromEntries(['chat', 'decision', 'embedding'].map(type => [type, live.filter(model => model.type === type).length])), {
		chat: 34,
		decision: 5,
		embedding: 3
	});
	// The seven chat ids below are absent from DSH 0.3.0-rc.4's bundled
	// pi-ai 1.9.0 catalog. This is why a `{ id }`-only save is not enough.
	for (const id of [
		'muse-ember-1.1',
		'deepseek-v4.1-flash-fast',
		'glm-5.3-fast',
		'kimi-k3.1-pro-fast',
		'kimi-k3.2-flash',
		'subq-savant-1.4',
		'subq-savant-1.5'
	]) assert.equal(byId.get(id)?.type, 'chat', id);
	assert.equal(byId.get('jev-1.16').type, 'decision');
	assert.equal(byId.get('text-embedding-3-small').type, 'embedding');
	assert.equal(normalizeModel(null), null);
	assert.equal(normalizeModel({ name: 'missing id' }), null);
});

test('keeps nested API pricing: cache-write variants and context overrides', () => {
	const gpt = byId.get('gpt-6-luna');
	assert.equal(gpt.price.input, 0.1);
	assert.equal(gpt.price.output, 0.5);
	assert.equal(gpt.price.cacheRead, 0.01);
	assert.equal(gpt.price.cacheWrite, null);
	assert.deepEqual(gpt.price.cacheWriteVariants, [{ ttl: '30m', price: 0.125 }, { ttl: '12h', price: 0.25 }]);
	assert.deepEqual(gpt.price.tiers, [{
		above: 272000,
		input: 0.2,
		output: 0.75,
		cacheRead: 0.02,
		cacheWrite: null,
		cacheWriteVariants: [{ ttl: '30m', price: 0.25 }, { ttl: '12h', price: 0.5 }]
	}]);
	const claude = byId.get('claude-haiku-5-5');
	assert.equal(claude.price.cacheWrite, 0.125);
	assert.deepEqual(claude.price.tiers, [{
		above: 100000,
		input: 0.5,
		output: 2.5,
		cacheRead: 0.05,
		cacheWrite: 0.625
	}]);
	assert.equal(claude.defaultReasoningEffort, 'medium');
	assert.equal(claude.reasoningToggle, true);
	const deepseek = byId.get('deepseek-v4.1-flash');
	assert.deepEqual({ input: deepseek.price.input, output: deepseek.price.output, cacheRead: deepseek.price.cacheRead }, { input: 0.15, output: 0.6, cacheRead: 0.003 });
	assert.equal(deepseek.price.cacheWrite, null);
	assert.deepEqual(deepseek.price.tiers, []);
	assert.equal(deepseek.peakMultiplier, 2);
	assert.equal(deepseek.zdr, true);
	assert.equal(deepseek.training, false);
	assert.equal(deepseek.limitedRegions, false);
	assert.deepEqual(deepseek.monthlyAllowance, { go: 100, goPlus: 200, goTeams: 105 });
	const grok = byId.get('grok-4.7');
	assert.equal(grok.zdr, false);
	assert.equal(grok.limitedRegions, true);
	assert.deepEqual(grok.monthlyAllowance, { go: 15, goPlus: 60, goTeams: 20 });
	const fast = byId.get('deepseek-v4.1-flash-fast');
	assert.equal(fast.peakMultiplier, 2);
	assert.equal(fast.price.input, 0.3);
	const iceman = byId.get('iceman-contributor-free');
	assert.equal(iceman.free, true);
	assert.equal(iceman.training, true);
	assert.deepEqual(iceman.monthlyAllowance, { go: null, goPlus: null, goTeams: null });
	// A non-context condition would be ignored rather than mislabeled.
	const shaped = normalizeModel({ id: 'synthetic', cost: { text: { input: { price: 1, overrides: [{ when: { utc_hours: { gte: '01:00' } }, price: 9 }] } } } });
	assert.equal(shaped.price.input, 1);
	assert.deepEqual(shaped.price.tiers, []);
});

test('builds complete DSH profiles with current names, limits and capabilities', () => {
	assert.equal(buildDshModelProfile(byId.get('jev-1.16')), null);
	assert.equal(buildDshModelProfile(byId.get('text-embedding-3-small')), null);
	const profiles = live.filter(model => model.type === 'chat').map(buildDshModelProfile);
	assert.equal(profiles.filter(Boolean).length, 34);
	for (const profile of profiles) {
		assert.ok(profile.id && profile.name);
		assert.ok(Number.isInteger(profile.contextWindow) && profile.contextWindow > 0);
		assert.ok(Number.isInteger(profile.maxTokens) && profile.maxTokens > 0);
		assert.equal(profile.input[0], 'text');
		const keys = ['contextWindow', 'id', 'input', 'maxTokens', 'name'];
		assert.deepEqual(Object.keys(profile).sort(), (profile.reasoningEfforts === undefined ? keys : [...keys, 'reasoningEfforts']).sort());
		if (profile.reasoningEfforts !== undefined && profile.reasoningEfforts !== false) {
			assert.ok(Object.keys(profile.reasoningEfforts).every(level => ['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'].includes(level)));
		}
	}
	const deepseek = buildDshModelProfile(byId.get('deepseek-v4.1-flash'));
	assert.deepEqual(deepseek, {
		id: 'deepseek-v4.1-flash',
		name: 'DeepSeek V4.1 Flash 1214',
		contextWindow: 1000000,
		maxTokens: 384000,
		input: ['text', 'image'],
		reasoningEfforts: { low: 'low', high: 'high', max: 'max' }
	});
	const fast = buildDshModelProfile(byId.get('deepseek-v4.1-flash-fast'));
	assert.deepEqual(fast.reasoningEfforts, { off: null, low: 'low', high: 'high', max: 'max' });
	assert.equal(fast.name, 'DeepSeek V4.1 Flash 1214 Fast');
	assert.equal(byId.get('iceman-contributor-free').context, 1048576);
	assert.equal(buildDshModelProfile(byId.get('iceman-contributor-free')).contextWindow, 1048576);
	assert.deepEqual(buildDshModelProfile(byId.get('muse-ember-1.1')).reasoningEfforts, {
		minimal: 'minimal', low: 'low', medium: 'medium', high: 'high', xhigh: 'xhigh', max: 'max'
	});
	const gpt = buildDshModelProfile(byId.get('gpt-6-luna'));
	assert.deepEqual(gpt.reasoningEfforts, { off: 'none', low: 'low', medium: 'medium', high: 'high', xhigh: 'xhigh', max: 'max' });
	assert.equal(gpt.maxTokens, 128000);
	assert.equal(gpt.contextWindow, 1050000);
	// Automatic-only reasoning is inherited for bundled ids; a new id without
	// declared levels is not given a fabricated effort list.
	const automatic = normalizeModel({ id: 'synthetic-auto', type: 'chat', capabilities: { reasoning: { supported: true } }, limit: { context: 1000, output: 100 } });
	assert.equal('reasoningEfforts' in buildDshModelProfile(automatic), false);
	const plain = normalizeModel({ id: 'synthetic-plain', type: 'chat', capabilities: { reasoning: { supported: false } }, limit: { context: 1000, output: 100 }, modalities: { input: ['text'] } });
	assert.equal(buildDshModelProfile(plain).reasoningEfforts, false);
	assert.deepEqual(buildDshModelProfile(plain).input, ['text']);
});

test('managed route carries self-contained profiles for old and brand-new models', () => {
	const ids = ['deepseek-v4.1-flash', 'kimi-k3.2-flash', 'muse-ember-1.1', 'subq-savant-1.5'];
	const route = buildManagedRoute(live, ids);
	assert.equal(route.api, MANAGED_MODEL_API);
	assert.equal(route.baseURL, MANAGED_MODEL_BASE_URL);
	assert.deepEqual(route.models.map(model => model.id), live.filter(model => ids.includes(model.id)).map(model => model.id));
	const all = buildManagedRoute(live, live.filter(model => model.type === 'chat').map(model => model.id));
	assert.equal(all.models.length, 34);
	assert.equal(new Set(all.models.map(model => model.id)).size, 34);
	assert.throws(() => buildManagedRoute(live, []), /至少要启用/);
	assert.throws(() => buildManagedRoute(live, ['jev-1.16']), /非聊天或不在当前目录/);
	assert.throws(() => buildManagedRoute(live, ['not-a-model']), /非聊天或不在当前目录/);
	assert.equal(buildManagedRoute(live, ['deepseek-v4.1-flash', 'deepseek-v4.1-flash']).models.length, 1);
});

test('detects stale `{id}` entries while accepting an up-to-date complete profile', () => {
	const model = byId.get('kimi-k3.2-flash');
	const desired = buildDshModelProfile(model);
	assert.equal(profileCovers({ id: model.id }, desired), false);
	assert.equal(profileCovers({ ...desired, input: [] }, desired), false);
	assert.equal(profileCovers({ ...desired, name: 'Old label' }, desired), false);
	assert.equal(profileCovers(structuredClone(desired), desired), true);
	// User-added compat is not written by this plugin and does not force churn.
	assert.equal(profileCovers({ ...structuredClone(desired), compat: { supportsStore: false } }, desired), true);
	// An upstream capability that disappeared must be cleared on the next sync.
	const automatic = buildDshModelProfile(byId.get('minimax-m3'));
	assert.equal('reasoningEfforts' in automatic, false);
	assert.equal(profileCovers({ ...automatic, reasoningEfforts: { low: 'low' } }, automatic), false);
});

test('gateway constants describe the 2026-12 OpenCode Go API', () => {
	assert.equal(DEFAULT_GATEWAY_URL, 'https://opencode.ai/inference/go');
	assert.equal(MANAGED_MODEL_BASE_URL, 'https://opencode.ai/inference/go/openai/v1');
	assert.equal(LEGACY_GATEWAY_URL, 'https://opencode.ai/zen/go');
	assert.equal(normalizeUrl('https://example.test/v1///'), 'https://example.test/v1');
	assert.equal(rawById.get('kimi-k3.2-flash').type, 'chat');
});

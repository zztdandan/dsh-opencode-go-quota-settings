// @ts-check
/**
 * Pure helpers for the OpenCode Go live model catalog.
 *
 * The gateway's `/v1/models` payload is richer than the original 2026-10
 * shape: costs now carry cache-write variants and context-price overrides,
 * models declare a `type` (chat / decision / embedding), and `go` describes
 * monthly allowances and privacy. These helpers normalize that payload and
 * turn chat rows into complete `@deepseek-ai/dsh-llm-pi-ai` model profiles.
 *
 * No I/O lives here so the rules can be unit-tested without a gateway or DSH.
 */

/** Current documented Go API root (quota, catalog and translated APIs). */
export const DEFAULT_GATEWAY_URL = "https://opencode.ai/inference/go";

/** Previous API root; still accepted for callers that configured it explicitly. */
export const LEGACY_GATEWAY_URL = "https://opencode.ai/zen/go";

/** Protocol and endpoint used by the route profile this plugin manages. */
export const MANAGED_MODEL_API = "openai-completions";
export const MANAGED_MODEL_BASE_URL = "https://opencode.ai/inference/go/openai/v1";

/** Every thinking level accepted by DSH 0.3's pi-ai profile schema. */
const DSH_THINKING_LEVELS = ["off", "minimal", "low", "medium", "high", "xhigh", "max"];

/** True for a non-array object. */
function asRecord(value) {
	return value !== null && typeof value === "object" && !Array.isArray(value) ? /** @type {Record<string, any>} */ (value) : undefined;
}

/** A non-empty string, or undefined. */
function nonEmptyString(value) {
	return typeof value === "string" && value.length > 0 ? value : undefined;
}

/** A finite number, or null. */
function numberOrNull(value) {
	return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** Positive integer, or undefined. */
function positiveInteger(value) {
	return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : undefined;
}

/**
 * Normalize `cache.write`, which is either a number or a TTL map such as
 * `{ "30m": 0.125, "12h": 0.25 }`. `price` stays a number when the gateway
 * names one, so the old display remains correct; `variants` preserves the map.
 * @param {unknown} cache
 */
function cacheWriteOf(cache) {
	const record = asRecord(cache);
	const write = record?.write;
	if (typeof write === "number" && Number.isFinite(write)) return { price: write, variants: /** @type {{ ttl: string, price: number }[]} */ ([]) };
	const variants = [];
	for (const [ttl, value] of Object.entries(asRecord(write) ?? {})) {
		const price = numberOrNull(value);
		if (price !== null) variants.push({ ttl, price });
	}
	return { price: null, variants };
}

/**
 * Normalize one token-price side (`input` or `output`) and its context
 * overrides. The live API uses `{ when: { context: { gt: N } }, ... }`.
 * Unknown conditions are deliberately ignored instead of being presented as
 * unconditional prices.
 * @param {any} node
 * @param {Map<number, any>} tiers
 */
function applyPriceNode(node, tiers, side) {
	const record = asRecord(node);
	if (record === undefined) return;
	const price = numberOrNull(record.price);
	if (price !== null) tiers.get(0)[side] = price;
	const cache = asRecord(record.cache);
	if (side === "input" && cache !== undefined) {
		tiers.get(0).cacheRead = numberOrNull(cache.read);
		const write = cacheWriteOf(cache);
		tiers.get(0).cacheWrite = write.price;
		if (write.variants.length > 0) tiers.get(0).cacheWriteVariants = write.variants;
	}
	for (const raw of Array.isArray(record.overrides) ? record.overrides : []) {
		const override = asRecord(raw);
		const above = numberOrNull(asRecord(asRecord(override?.when)?.context)?.gt);
		if (override === undefined || above === null) continue;
		if (!tiers.has(above)) tiers.set(above, { above, input: null, output: null, cacheRead: null, cacheWrite: null });
		const tier = tiers.get(above);
		const overridePrice = numberOrNull(override.price);
		if (overridePrice !== null) tier[side] = overridePrice;
		const overrideCache = asRecord(override.cache);
		if (side === "input" && overrideCache !== undefined) {
			if (numberOrNull(overrideCache.read) !== null) tier.cacheRead = numberOrNull(overrideCache.read);
			const write = cacheWriteOf(overrideCache);
			if (write.price !== null) tier.cacheWrite = write.price;
			if (write.variants.length > 0) tier.cacheWriteVariants = write.variants;
		}
	}
}

/**
 * Reduce one `/v1/models` entry to the facts the settings page and profile
 * builder need. The catalog is upstream-owned and richer than the page;
 * unknown fields are dropped rather than forwarded.
 * @param {unknown} raw
 */
export function normalizeModel(raw) {
	const model = asRecord(raw);
	const id = nonEmptyString(model?.id);
	if (id === undefined) return null;
	const limit = asRecord(model?.limit) ?? {};
	const capabilities = asRecord(model?.capabilities) ?? {};
	const tools = asRecord(capabilities.tools);
	const reasoning = asRecord(capabilities.reasoning) ?? {};
	const modalities = asRecord(model?.modalities) ?? {};
	const input = Array.isArray(modalities.input) ? modalities.input.filter(value => typeof value === "string") : [];
	const cost = asRecord(model?.cost) ?? {};
	const textCost = asRecord(cost.text) ?? {};

	/** @type {Map<number, any>} */
	const tierMap = new Map([[0, { above: 0, input: null, output: null, cacheRead: null, cacheWrite: null, cacheWriteVariants: null }]]);
	applyPriceNode(textCost.input, tierMap, "input");
	applyPriceNode(textCost.output, tierMap, "output");
	const tiers = [...tierMap.values()]
		.filter(tier => tier.above > 0)
		.sort((left, right) => left.above - right.above)
		.map(tier => ({
			above: tier.above,
			input: tier.input,
			output: tier.output,
			cacheRead: tier.cacheRead,
			cacheWrite: tier.cacheWrite,
			...(tier.cacheWriteVariants == null ? {} : { cacheWriteVariants: tier.cacheWriteVariants })
		}));
	const base = tierMap.get(0);
	const multipliers = Array.isArray(cost.multipliers) ? cost.multipliers : [];
	let peakMultiplier = null;
	for (const multiplier of multipliers) {
		const factor = numberOrNull(asRecord(multiplier)?.factor);
		if (factor !== null && factor > 1 && (peakMultiplier === null || factor > peakMultiplier)) peakMultiplier = factor;
	}
	const api = asRecord(model?.api);
	const price = {
		input: base.input,
		output: base.output,
		cacheRead: base.cacheRead,
		cacheWrite: base.cacheWrite,
		cacheWriteVariants: base.cacheWriteVariants,
		tiers
	};
	const go = asRecord(model?.go) ?? {};
	const allowance = asRecord(go.monthly_usage) ?? {};
	const reasoningDefault = asRecord(reasoning.default);
	const reasoningBudget = asRecord(reasoning.budget);
	return {
		id,
		name: nonEmptyString(model?.name) ?? id,
		type: nonEmptyString(model?.type) ?? "chat",
		canonicalId: nonEmptyString(model?.canonical_id) ?? null,
		family: nonEmptyString(model?.family) ?? null,
		description: nonEmptyString(model?.description) ?? null,
		context: numberOrNull(limit.context),
		output: numberOrNull(limit.output),
		inputLimit: numberOrNull(limit.input),
		input,
		vision: input.some(value => value.startsWith("image/") || value === "image"),
		tools: tools?.supported === true,
		reasoning: reasoning.supported === true,
		reasoningEfforts: Array.isArray(reasoning.effort) ? reasoning.effort.filter(value => typeof value === "string") : [],
		reasoningToggle: reasoning.toggle === true,
		defaultReasoningEffort: nonEmptyString(reasoningDefault?.value) ?? null,
		reasoningBudgetMax: numberOrNull(reasoningBudget?.max),
		structuredOutput: capabilities.structured_output === true,
		price,
		free: base.input === 0 && base.output === 0,
		peakMultiplier,
		protocols: api === undefined ? [] : Object.keys(api),
		recommendedProtocol: nonEmptyString(model?.recommended_api) ?? null,
		monthlyAllowance: {
			go: numberOrNull(allowance.go),
			goPlus: numberOrNull(allowance["go-plus"]),
			goTeams: numberOrNull(allowance["go-teams"])
		},
		zdr: typeof go.zdr === "boolean" ? go.zdr : null,
		training: typeof go.training === "boolean" ? go.training : null,
		limitedRegions: typeof go.limited_regions === "boolean" ? go.limited_regions : null,
		featured: go.featured === true,
		openWeights: model?.open_weights === true,
		knowledge: nonEmptyString(model?.knowledge) ?? null,
		releaseDate: nonEmptyString(model?.release_date) ?? null,
		lastUpdated: nonEmptyString(model?.last_updated) ?? null
	};
}

/**
 * DSH's model profile accepts `text` and `image` only. The gateway lists
 * concrete MIME types, including audio/video/PDF for some chat models; those
 * are deliberately not advertised as DSH image input.
 * @param {string[]} input
 */
function dshInputs(input) {
	const values = Array.isArray(input) ? input : [];
	const result = ["text"];
	if (values.some(value => value === "image" || value.startsWith("image/"))) result.push("image");
	return result;
}

/**
 * Translate live reasoning metadata to DSH's `reasoningEfforts` map.
 *
 * - `none` on the wire is DSH's `off` level.
 * - A toggleable model that does not list `none` still gets `off: null`, the
 *   built-in pi-ai convention for "let the protocol disable thinking".
 * - Automatic-only models (`supported: true` without an effort list) return
 *   undefined so an installed catalog entry keeps its own capability. A brand
 *   new model with no declared levels is served as non-reasoning until the
 *   gateway advertises levels DSH can represent.
 * @param {ReturnType<typeof normalizeModel> & {}} model
 * @returns {false | Record<string, string | null> | undefined}
 */
function dshReasoning(model) {
	if (model.reasoning !== true) return false;
	/** @type {Set<string>} */
	const declared = new Set();
	for (const raw of Array.isArray(model.reasoningEfforts) ? model.reasoningEfforts : []) {
		const name = raw.toLowerCase();
		const key = name === "none" ? "off" : name;
		if (DSH_THINKING_LEVELS.includes(key)) declared.add(key);
	}
	if (model.reasoningToggle === true) declared.add("off");
	if (!DSH_THINKING_LEVELS.some(level => level !== "off" && declared.has(level))) return undefined;
	/** @type {Record<string, string | null>} */
	const efforts = {};
	for (const level of DSH_THINKING_LEVELS) {
		if (!declared.has(level)) continue;
		if (level === "off") {
			const raw = (model.reasoningEfforts ?? []).map(value => value.toLowerCase()).find(value => value === "none" || value === "off");
			efforts.off = raw === "none" ? "none" : raw === "off" ? "off" : null;
		} else {
			efforts[level] = level;
		}
	}
	return efforts;
}

/**
 * Build one complete DSH `models` entry from a live chat model.
 *
 * The entry is self-contained so it no longer depends on the installed
 * pi-ai catalog having learned the id yet. Returning the gateway's live
 * `name`, context, output ceiling, image support and reasoning levels also
 * refreshes labels and limits of models that happen to be bundled already.
 * Non-chat entries (decision / embedding) return null.
 * @param {ReturnType<typeof normalizeModel> & {}} model
 */
export function buildDshModelProfile(model) {
	if (model.type !== "chat") return null;
	const profile = { id: model.id, name: nonEmptyString(model.name) ?? model.id };
	const contextWindow = positiveInteger(model.context);
	if (contextWindow !== undefined) profile.contextWindow = contextWindow;
	const maxTokens = positiveInteger(model.output);
	if (maxTokens !== undefined) profile.maxTokens = maxTokens;
	profile.input = dshInputs(model.input);
	const efforts = dshReasoning(model);
	if (efforts !== undefined) profile.reasoningEfforts = efforts;
	return profile;
}

/**
 * Build the managed route fields for the selected chat models.
 *
 * OpenCode Go documents that every text model works through every gateway
 * API (the Console translates). DSH 0.3 allows one `api` / `baseURL` per
 * provider route, while the installed pi-ai catalog mixes Responses,
 * Anthropic, Gemini and Chat Completions. Pinning the managed route to the
 * OpenAI Chat Completions endpoint therefore makes models missing from the
 * installed catalog serviceable in the same picker as the bundled models.
 * @param {ReturnType<typeof normalizeModel>[]} models
 * @param {string[]} enabledIds
 */
export function buildManagedRoute(models, enabledIds) {
	if (!Array.isArray(enabledIds) || enabledIds.length === 0) throw new Error("至少要启用一个聊天模型");
	const ids = [...new Set(enabledIds)];
	const chat = new Map(models.filter(model => model.type === "chat").map(model => [model.id, model]));
	const invalid = ids.filter(id => !chat.has(id));
	if (invalid.length > 0) throw new Error(`不能启用非聊天或不在当前目录中的模型：${invalid.join(", ")}`);
	const selected = new Set(ids);
	const profiles = models.filter(model => selected.has(model.id)).map(buildDshModelProfile).filter(Boolean);
	return { api: MANAGED_MODEL_API, baseURL: MANAGED_MODEL_BASE_URL, models: profiles };
}

/** Structural equality that ignores undefined object members. */
function sameValue(left, right) {
	if (left === right) return true;
	if (Array.isArray(left) || Array.isArray(right)) {
		return Array.isArray(left) && Array.isArray(right) && left.length === right.length && left.every((value, index) => sameValue(value, right[index]));
	}
	const a = asRecord(left);
	const b = asRecord(right);
	if (a === undefined || b === undefined) return false;
	const aKeys = Object.keys(a).filter(key => a[key] !== undefined);
	const bKeys = Object.keys(b).filter(key => b[key] !== undefined);
	return aKeys.length === bKeys.length && aKeys.every(key => Object.prototype.hasOwnProperty.call(b, key) && sameValue(a[key], b[key]));
}

/**
 * Whether a stored `models` entry already carries every field the live catalog
 * defines. Extra fields (for example a hand-written `compat`) are left alone
 * and do not make the stored row stale.
 * @param {unknown} stored
 * @param {ReturnType<typeof buildDshModelProfile> & {}} desired
 */
export function profileCovers(stored, desired) {
	const record = asRecord(stored);
	if (record === undefined) return false;
	// Compare exactly the fields this plugin owns. An outdated capability that
	// upstream has since removed (for example an old reasoningEfforts map on a
	// now automatic-only model) must be cleared, so absence is significant.
	// Other fields such as a hand-written `compat` stay under the user's care.
	for (const key of ["id", "name", "contextWindow", "maxTokens", "input", "reasoningEfforts"]) {
		if (!sameValue(record[key], desired[key])) return false;
	}
	return true;
}

/** Strip trailing slashes for comparisons. */
export function normalizeUrl(value) {
	return typeof value === "string" ? value.replace(/\/+$/, "") : "";
}

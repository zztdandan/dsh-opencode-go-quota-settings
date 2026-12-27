// @ts-check
/**
 * dsh-opencode-go-quota-settings — host half (settings-page fork of
 * dsh-opencode-go-usage).
 *
 * Watches your OpenCode GO plan quota through the official gateway endpoint
 * (`https://opencode.ai/inference/go/v1/usage`). Proxied through a same-origin route
 * so the browser widget never sees your API key and no CORS is involved.
 *
 * - `GET /dsh-opencode-go-quota-settings/usage` — quota proxy (rolling / weekly /
 *   monthly window percentages from the official API) plus a secret-free
 *   key/config snapshot. `?refresh=1` bypasses the host-side TTL.
 * - `GET /dsh-opencode-go-quota-settings/models` — the official `/v1/models`
 *   catalog, normalized for the settings page (limits, capabilities, prices,
 *   peak multipliers). Cached for five minutes; `?refresh=1` bypasses it.
 * - `/opencode-go-quota` chat command — prints the same numbers as text.
 * - Settings page — the browser half registers a `settings.section` page
 *   (Settings → OpenCode GO) through the official client-modules scan
 *   (`dsh.client` + `exports["./client"]`); no sidebar widget is registered.
 *
 * Key sharing (the point of this fork):
 *
 *   The quota key is resolved from the SAME places DSH's own `opencode-go`
 *   model route resolves its key, in the same order:
 *
 *   1. the credential reference the live `llm-pi-ai` profile names
 *      (`providers.opencode-go.apiKeyEnv` / `providers.opencode.apiKeyEnv`);
 *   2. the stored pi-ai credential record `llm-pi-ai/opencode-go` written by
 *      the authorization seam (a keyless route authenticates from it);
 *   3. pi-ai's native `OPENCODE_API_KEY` reference (environment or
 *      `$DSH_HOME/.credentials.yaml`);
 *   4. this plugin's own `apiKeyEnv` (default `OPENCODE_GO_API_KEY`, the
 *      reference the Models page derives for the `opencode-go` route).
 *
 *   The settings page therefore needs no duplicate key: whatever is already
 *   configured for the model route is what the quota endpoint uses. Saving a
 *   key from the page writes the same reference and (when the route has no
 *   key reference yet) adds `providers.<route>.apiKeyEnv` through the regular
 *   `settings/mutate` remote — the exact two writes the Models page performs.
 *
 * Installation / configuration (official DSH flows):
 *   - Install: `dsh plugin --profile web add github:zztdandan/dsh-opencode-go-quota-settings` — the
 *     `dsh.bundle.patch` declaration makes the CLI reconcile this package into
 *     the profile's bundle layer stack automatically (no manual patch edits).
 *   - Configure: the loader picks the exported `Config` schema up by itself —
 *     DSH 2.x removed `ctx.settings.register`, so this plugin no longer
 *     registers a namespace by hand. Every field is `.volatile()`, which is
 *     what surfaces it in Settings → Plugins → Plugin configuration and lets
 *     edits hot-apply; a legacy `~/.dsh/settings.yaml` section is migrated
 *     into this entry by the host on first boot. API keys themselves live in
 *     the credentials domain, never in settings.
 *
 * Config fields:
 *   - apiKeyEnv:    fallback credential ref / env var (default OPENCODE_GO_API_KEY);
 *                   only used when the model route names no reference and
 *                   supplies no other key.
 *   - baseUrl:      GO gateway base (default https://opencode.ai/inference/go)
 *   - cacheMs:      host-side cache TTL (default 30000)
 *   - injectSessionHeader: runtime `x-opencode-session` fix (default true);
 *                   the GO gateway 400s chat requests without it. The gateway
 *                   base is read from the called provider's own live config
 *                   (`llm-pi-ai.providers.<route>.baseURL` via the loader), so
 *                   no host names are hard-coded.
 */

import { createHash } from "node:crypto";
import z from "@deepseek-ai/schemastery";
import { authorizeKeyCheck, createKeyCheckHandler } from "./validate-key.js";
import { patchFetch, recordStream, sessionDiag, sessionHeaderCount, withSession } from "./opencode-session.js";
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
} from "./model-catalog.js";

export const name = "dsh-opencode-go-quota-settings";

/** Required services: web routes, chat commands, credentials. */
export const inject = ["webServer", "commands", "credentials", "llm", "settings"];

/** Settings namespace owned by this plugin. */
export const namespace = "dsh-opencode-go-quota-settings";

const DEFAULT_BASE_URL = DEFAULT_GATEWAY_URL;
const DEFAULT_API_KEY_ENV = "OPENCODE_GO_API_KEY";
const DEFAULT_CACHE_MS = 30_000;
const DEFAULT_REFRESH_MS = 60_000;
const MODELS_CACHE_MS = 5 * 60_000;
const DEFAULT_REQUEST_TIMEOUT_MS = 20_000;
/** pi-ai's own provider id for the OpenCode GO route. */
const MODEL_ROUTE = "opencode-go";
/** OpenCode Zen; shares the OpenCode API key and is a harmless key source. */
const FALLBACK_MODEL_ROUTE = "opencode";
/** pi-ai's native API-key reference for both OpenCode routes. */
const NATIVE_API_KEY_ENV = "OPENCODE_API_KEY";
/** Scope pi-ai writes its provider credential records under (`llm-pi-ai/<route>`). */
const PI_AI_RECORD_SCOPE = "llm-pi-ai";

/**
 * Mark one field live-editable when the resolved schemastery supports it.
 *
 * `.volatile()` only exists in schemastery >= 3.18.4, and DSH resolves a
 * plugin's own dependencies from the profile first — so an older hoisted copy
 * (e.g. 3.18.2, installed while the plugin's range still allowed it) wins over
 * the installation's newer one, and an unguarded call fails activation with
 * `TypeError: ...volatile is not a function`. With an older copy the plugin
 * still activates from its entry config; it only loses the auto-generated
 * settings page and hot-edit, which need real volatile refs.
 * @template T
 * @param {T} field
 * @returns {T}
 */
function live(field) {
	return typeof field?.volatile === "function" ? field.volatile() : field;
}

/**
 * Settings schema for this plugin's namespace.
 *
 * DSH 2.x details:
 * - Fields are marked live/volatile (see {@link live}), so they appear in
 *   Settings → Plugins → Plugin configuration and edits hot-apply (the host
 *   mutates the running volatile refs; this plugin re-reads config on every
 *   request/command).
 * - The loader consumes `Config` directly — no `ctx.settings.register` (that
 *   service method was removed in 2.x, and calling it fails activation with
 *   `TypeError: ctx.settings.register is not a function`).
 * - `apiKeyEnv` is a credential ref (`role("credential-ref")`), mirroring
 *   DSH's own providers; the value itself stays out of settings.
 * - `refreshMs` drives the browser's poll interval; `cacheMs` bounds the
 *   host-side upstream cache.
 * - `showModels` and `showDiagnostics` control the optional cards on the
 *   settings page (the model catalog and the troubleshooting details).
 * - `injectSessionHeader` enables the runtime `x-opencode-session` fix: the
 *   gateway 400s chat-completion requests without it (see lib/opencode-session.js).
 */
export const Config = z.object({
	accounts: live(z.array(z.object({ label: z.string().required(), ref: z.string().required(), restore: z.string(), fingerprint: z.string(), alias: z.string() })).default([]).hidden()),
	apiKeyEnv: live(z.string().role("credential-ref").default(DEFAULT_API_KEY_ENV)
		.description("密钥变量名。保存密钥时写入的凭据引用，默认 OPENCODE_GO_API_KEY。").hidden()),
	baseUrl: live(z.string().default(DEFAULT_BASE_URL)
		.description("网关地址。OpenCode Go 的 API 根地址，默认 https://opencode.ai/inference/go。").hidden()),
	cacheMs: live(z.number().min(0).max(3_600_000).default(DEFAULT_CACHE_MS)
		.description("额度缓存。同一份额度在主机侧复用多久，单位毫秒。").hidden()),
	refreshMs: live(z.number().min(15_000).max(3_600_000).default(DEFAULT_REFRESH_MS)
		.description("刷新间隔。额度卡片自动刷新的间隔，单位毫秒。").hidden()),
	modelsCacheMs: live(z.number().min(60_000).max(86_400_000).default(MODELS_CACHE_MS)
		.description("模型目录缓存。官方模型清单在主机侧缓存多久，单位毫秒。").hidden()),
	requestTimeoutMs: live(z.number().min(1_000).max(120_000).default(DEFAULT_REQUEST_TIMEOUT_MS)
		.description("请求超时。访问额度与模型接口的超时，单位毫秒。").hidden()),
	injectSessionHeader: live(z.boolean().default(true)
		.description("会话头注入。请求缺少 x-opencode-session 时网关会拒绝，保持开启。").hidden()),
	showModels: live(z.boolean().default(true)
		.description("显示模型目录。网页设置页是否显示官方模型清单。").hidden()),
	showDiagnostics: live(z.boolean().default(false)
		.description("显示诊断信息。网页设置页是否显示排查用快照。").hidden())
});

/** True for a non-array object. */
function asRecord(value) {
	return value !== null && typeof value === "object" && !Array.isArray(value) ? value : undefined;
}

/** A non-empty string, or undefined. */
function nonEmptyString(value) {
	return typeof value === "string" && value.length > 0 ? value : undefined;
}

/**
 * Read a small JSON request body.
 * @param {import('node:http').IncomingMessage} req
 * @param {number} limit
 * @returns {Promise<any>}
 */
function readJsonBody(req, limit) {
	return new Promise((resolve, reject) => {
		let size = 0;
		const chunks = [];
		req.on("data", (chunk) => {
			size += chunk.length;
			if (size > limit) {
				reject(new Error("请求太大"));
				req.destroy();
				return;
			}
			chunks.push(chunk);
		});
		req.on("end", () => {
			try {
				resolve(chunks.length === 0 ? null : JSON.parse(Buffer.concat(chunks).toString("utf8")));
			} catch {
				reject(new Error("请求格式不对"));
			}
		});
		req.on("error", reject);
	});
}

/** Unwrap a cosmokit volatile reference (schema `.volatile()` fields resolve to refs). */
function unwrap(value) {
	return value !== null && typeof value === "object" && typeof value.get === "function" ? value.get() : value;
}

/** Entry ids / package names probed when reading another plugin's live config. */
const LOCALE_ENTRY_SOURCES = ["locale", "@deepseek-ai/dsh-client-locale"];
const PI_AI_ENTRY_SOURCES = ["llm-pi-ai", "@deepseek-ai/dsh-llm-pi-ai"];

/**
 * Read one live loader entry. `sources` is probed as (entry id, then package
 * name); the first active match wins. Returns `undefined` when no match is live
 * yet — callers fall back to their own defaults, so load order never blocks
 * activation.
 * @param {import('@deepseek-ai/cordis').Context} ctx
 * @param {string[]} sources
 * @returns {any | undefined}
 */
function liveEntry(ctx, sources) {
	const loader = ctx.loader ?? ctx.root?.loader;
	if (!loader || typeof loader.entries !== "function") return undefined;
	for (const probe of sources) {
		for (const entry of loader.entries()) {
			if (!entry?.fiber || entry.fiber.uid == null || entry.disabled) continue;
			if (entry.options?.id === probe || entry.options?.name === probe) return entry;
			// The computed id carries the owning group's prefix; reading it can
			// throw for an entry with no parent group, so it is probed last.
			let qualified;
			try {
				qualified = entry.id;
			} catch {
				qualified = undefined;
			}
			if (qualified === probe) return entry;
		}
	}
	return undefined;
}

/**
 * Read another profile entry's resolved config from the loader.
 * @param {import('@deepseek-ai/cordis').Context} ctx
 * @param {string[]} sources
 * @returns {Record<string, unknown> | undefined}
 */
function liveEntryConfig(ctx, sources) {
	return liveEntry(ctx, sources)?.fiber?.config;
}

/**
 * The settings namespace of a live entry. `llm-pi-ai` uses its own entry id as
 * the settings namespace, so a deployment that mounts it under another id must
 * be followed rather than assumed.
 * @param {any} entry
 * @returns {string | null}
 */
function entryNamespace(entry) {
	try {
		return nonEmptyString(entry?.options?.id) ?? nonEmptyString(entry?.id) ?? null;
	} catch {
		return null;
	}
}

/**
 * Read the live `llm-pi-ai` provider profiles and locate the OpenCode route.
 * @param {import('@deepseek-ai/cordis').Context} ctx
 */
function readModelConfig(ctx) {
	const entry = liveEntry(ctx, PI_AI_ENTRY_SOURCES);
	let providers = {};
	try {
		providers = asRecord(unwrap(entry?.fiber?.config?.providers)) ?? {};
	} catch {
		providers = {};
	}
	const goProfile = asRecord(providers[MODEL_ROUTE]);
	const fallbackProfile = asRecord(providers[FALLBACK_MODEL_ROUTE]);
	const profile = goProfile ?? fallbackProfile;
	const route = goProfile !== undefined ? MODEL_ROUTE : fallbackProfile !== undefined ? FALLBACK_MODEL_ROUTE : MODEL_ROUTE;
	return {
		entry,
		providers,
		profile,
		route,
		namedRef: nonEmptyString(profile?.apiKeyEnv),
		settingsNs: entryNamespace(entry)
	};
}

/**
 * Read the configured DSH default model, if the entry is mounted. The card
 * only uses it to highlight the model new sessions select.
 * @param {import('@deepseek-ai/cordis').Context} ctx
 * @returns {{ provider: string, model: string | null } | null}
 */
function readDefaultModel(ctx) {
	try {
		const config = liveEntryConfig(ctx, ["agent-default-model"]);
		if (config === undefined) return null;
		const provider = nonEmptyString(unwrap(config.provider));
		if (provider === undefined) return null;
		return { provider, model: nonEmptyString(unwrap(config.model)) ?? null };
	} catch {
		return null;
	}
}

/**
 * A stable, non-reversible fingerprint so a user can compare the quota key
 * with the model key without either literal leaving the host.
 * @param {string | null} key
 * @returns {string | null}
 */
function fingerprintOf(key) {
	return key === null || key.length === 0
		? null
		: createHash("sha256").update(key).digest("hex").slice(0, 12);
}

/**
 * Fetch the Go model catalog. This is the same endpoint the official docs
 * publish (`GET /v1/models`); it needs the same key as usage and returns rich
 * metadata: context/output limits, modalities, capabilities, and prices.
 * @param {string} baseUrl
 * @param {string} apiKey
 * @param {number} [timeoutMs]
 */
async function fetchModels(baseUrl, apiKey, timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS) {
	const started = Date.now();
	const res = await fetch(`${baseUrl.replace(/\/+$/, "")}/v1/models`, {
		headers: { Authorization: `Bearer ${apiKey}` },
		signal: AbortSignal.timeout(timeoutMs)
	});
	const latencyMs = Date.now() - started;
	const text = await res.text().catch(() => "");
	if (!res.ok) throw new Error(`gateway ${res.status}: ${text.slice(0, 300)}`);
	let body;
	try {
		body = JSON.parse(text);
	} catch {
		throw new Error("models endpoint returned invalid JSON");
	}
	const raw = Array.isArray(body?.data) ? body.data : Array.isArray(body?.models) ? body.models : [];
	const models = raw.map(normalizeModel).filter(Boolean);
	return { models, latencyMs, fetchedAt: new Date().toISOString() };
}

/**
 * Resolve one credential reference through the DSH credentials service
 * (process env, `$DSH_HOME/.credentials.yaml`, `.env` layers).
 * @param {import('@deepseek-ai/cordis').Context} ctx
 * @param {string} refName
 * @returns {Promise<string | null>}
 */
async function resolveCredentialRef(ctx, refName) {
	try {
		const hit = await ctx.credentials.resolve(refName);
		return nonEmptyString(hit?.value) ?? null;
	} catch {
		return null;
	}
}

/**
 * Describe one reference for the status snapshot (never returns the value).
 * @param {import('@deepseek-ai/cordis').Context} ctx
 * @param {string} refName
 */
async function describeCredentialRef(ctx, refName) {
	try {
		const info = await ctx.credentials.describe(refName);
		return {
			configured: info?.configured === true,
			writable: info?.writable !== false,
			source: nonEmptyString(info?.source) ?? null
		};
	} catch {
		return { configured: false, writable: true, source: null };
	}
}

/**
 * Read the pi-ai credential record a keyless route authenticates from.
 * `llm-pi-ai` writes `llm-pi-ai/<provider id>` records through the authorization
 * seam; a route that names no `apiKeyEnv` consumes that record before its
 * native environment variables.
 * @param {import('@deepseek-ai/cordis').Context} ctx
 * @param {string} route
 * @returns {Promise<string | null>}
 */
async function readCredentialRecord(ctx, route) {
	if (typeof ctx.credentials.readRecord !== "function") return null;
	try {
		const record = await ctx.credentials.readRecord(`${PI_AI_RECORD_SCOPE}/${route}`);
		return record?.kind === "api-key" ? (nonEmptyString(record.key) ?? null) : null;
	} catch {
		return null;
	}
}

/**
 * Build the key facts shared by the quota proxy and the settings page.
 *
 * The `status` half is safe to serialize (no key); `key` is the resolved
 * literal and must never leave the host.
 * @param {import('@deepseek-ai/cordis').Context} ctx
 * @param {{ apiKeyEnv: string, baseUrl: string, cacheMs: number, injectSessionHeader: boolean, locale: string }} config
 */
async function inspectKey(ctx, config) {
	const model = readModelConfig(ctx);
	const pluginRef = nonEmptyString(config.apiKeyEnv) ?? DEFAULT_API_KEY_ENV;

	const recordKey = await readCredentialRecord(ctx, model.route);
	const record = recordKey === null ? null : { route: model.route, key: recordKey };

	/** @type {{ ref: string, kind: "ref" | "record" | "literal", source: string, value: string | null }[]} */
	const sources = [];
	// A literal secret can only come from an entry config a person edited by
	// hand; it outranks every stored reference because it is the most direct
	// statement of intent. The App writes secrets to the credential store
	// instead, so this normally stays absent.
	if (nonEmptyString(config.apiKey)) sources.push({ ref: "(settings)", kind: "literal", source: "settings", value: config.apiKey });
	if (model.namedRef !== undefined) sources.push({ ref: model.namedRef, kind: "ref", source: "model", value: null });
	if (record !== null) sources.push({ ref: `${PI_AI_RECORD_SCOPE}/${record.route}`, kind: "record", source: "record", value: record.key });
	sources.push({ ref: NATIVE_API_KEY_ENV, kind: "ref", source: "native", value: null });
	if (pluginRef !== NATIVE_API_KEY_ENV && pluginRef !== model.namedRef) {
		sources.push({ ref: pluginRef, kind: "ref", source: pluginRef === DEFAULT_API_KEY_ENV ? "derived" : "plugin", value: null });
	}
	if (DEFAULT_API_KEY_ENV !== pluginRef && DEFAULT_API_KEY_ENV !== NATIVE_API_KEY_ENV && DEFAULT_API_KEY_ENV !== model.namedRef) {
		sources.push({ ref: DEFAULT_API_KEY_ENV, kind: "ref", source: "derived", value: null });
	}

	const seen = new Set();
	const candidates = [];
	for (const source of sources) {
		if (seen.has(source.ref)) continue;
		seen.add(source.ref);
		const value = source.kind === "ref" ? await resolveCredentialRef(ctx, source.ref) : source.value;
		candidates.push({ ...source, value, configured: value !== null });
	}
	const configuredRefs = new Set(candidates.filter(candidate => candidate.configured).map(candidate => candidate.ref));
	// A named model reference is authoritative even when it is missing: pi-ai
	// does not silently fall back to another credential in that case.
	const effective = model.namedRef !== undefined
		? candidates.find(candidate => candidate.ref === model.namedRef && candidate.configured) ?? null
		: candidates.find(candidate => candidate.configured) ?? null;

	// The route the model itself consumes: a named reference wins; otherwise a
	// stored record; otherwise pi-ai's native environment reference.
	const modelRecord = record !== null && record.route === model.route ? record : null;
	const modelConfigured = model.profile !== undefined && (model.namedRef !== undefined
		? configuredRefs.has(model.namedRef)
		: modelRecord !== null || configuredRefs.has(NATIVE_API_KEY_ENV));

	// Where the settings page writes. Mirror the model's own reference when it
	// names one; otherwise keep the already-configured native/derived reference
	// instead of creating a second copy. A stored record has no write API here,
	// so switching to an explicit reference is the only way to update it from
	// this page.
	/** @type {string} */
	let targetRef;
	if (model.namedRef !== undefined) targetRef = model.namedRef;
	else if (record !== null) targetRef = pluginRef;
	else if (configuredRefs.has(NATIVE_API_KEY_ENV)) targetRef = NATIVE_API_KEY_ENV;
	else if (configuredRefs.has(pluginRef)) targetRef = pluginRef;
	else if (configuredRefs.has(DEFAULT_API_KEY_ENV)) targetRef = DEFAULT_API_KEY_ENV;
	else targetRef = pluginRef;
	const targetInfo = await describeCredentialRef(ctx, targetRef);

	const needsProfile = model.profile === undefined
		|| (model.namedRef === undefined && (modelRecord !== null || targetRef !== NATIVE_API_KEY_ENV));

	return {
		key: effective !== null ? effective.value : null,
		status: {
			configured: effective !== null,
			ref: effective?.ref ?? null,
			source: effective?.source ?? null,
			fingerprint: fingerprintOf(effective?.value ?? null),
			targetRef,
			writable: targetInfo.writable,
			baseUrl: config.baseUrl,
			model: {
				route: model.route,
				targetRoute: MODEL_ROUTE,
				settingsNs: model.settingsNs,
				profile: model.profile !== undefined,
				apiKeyEnv: model.namedRef ?? null,
				configured: modelConfigured,
				needsProfile
			},
			candidates: candidates.map(candidate => ({
				ref: candidate.ref,
				kind: candidate.kind,
				source: candidate.source,
				configured: candidate.configured
			}))
		}
	};
}

/**
 * Add the plugin's own editable config and the DSH default model to a key
 * status. Kept out of {@link inspectKey} so both HTTP routes share one shape.
 * @param {any} status
 * @param {import('@deepseek-ai/cordis').Context} ctx
 * @param {{ apiKeyEnv: string, baseUrl: string, cacheMs: number, refreshMs: number, injectSessionHeader: boolean, showModels: boolean, showDiagnostics: boolean }} config
 * @param {string} settingsNs
 */
function decorateStatus(status, ctx, config, settingsNs) {
	return {
		...status,
		settingsNs,
		defaultModel: readDefaultModel(ctx),
		config: {
			apiKeyEnv: config.apiKeyEnv,
			baseUrl: config.baseUrl,
			cacheMs: config.cacheMs,
			refreshMs: config.refreshMs,
			modelsCacheMs: config.modelsCacheMs,
			requestTimeoutMs: config.requestTimeoutMs,
			injectSessionHeader: config.injectSessionHeader,
			showModels: config.showModels,
			showDiagnostics: config.showDiagnostics
		}
	};
}

/** The no-key diagnostic, naming both configuration surfaces. */
function missingKeyMessage(locale, status) {
	const refs = [...new Set((status?.candidates ?? [])
		.map(candidate => candidate.ref)
		.filter(ref => !ref.includes("/")))];
	const list = refs.length > 0 ? refs.join(" / ") : DEFAULT_API_KEY_ENV;
	return locale === "en"
		? `OpenCode GO: no API key found. Save one in Settings → OpenCode GO, or configure Settings → Models → OpenCode Go (credential ${list}).`
		: `OpenCode GO: 未找到 API key。可在「设置 → OpenCode GO」中保存，或在「设置 → 模型 → OpenCode Go」中配置（凭据 ${list}）。`;
}

/** Fetch the GO plan quota payload from the gateway. */
async function fetchUsage(baseUrl, apiKey, timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS) {
	const res = await fetch(`${baseUrl.replace(/\/+$/, "")}/v1/usage`, {
		headers: { Authorization: `Bearer ${apiKey}` },
		signal: AbortSignal.timeout(timeoutMs)
	});
	if (!res.ok) {
		const body = await res.text().catch(() => "");
		throw new Error(`gateway ${res.status}: ${body.slice(0, 300)}`);
	}
	return await res.json();
}

/** Human-friendly chat output, localized (zh | en). */
function renderUsageText(data, lang) {
	const zh = lang !== "en";
	const u = data?.usage;
	if (!u || typeof u !== "object") return "OpenCode GO: unexpected response shape.";
	const lines = [zh ? "OpenCode GO 套餐用量:" : "OpenCode GO plan usage:"];
	const defs = [
		["rolling", zh ? "滚动窗口 (5h)" : "Rolling (5h)"],
		["weekly", zh ? "周窗口" : "Weekly"],
		["monthly", zh ? "月窗口" : "Monthly"]
	];
	for (const [key, label] of defs) {
		const w = u[key];
		if (!w || typeof w.percent !== "number") continue;
		const status = w.status === "ok" ? (zh ? "正常" : "ok") : w.status;
		const resets = w.resetsAt
			? (zh ? `重置于 ${new Date(w.resetsAt).toLocaleString("zh-CN")}` : `resets at ${new Date(w.resetsAt).toLocaleString("en-US")}`)
			: "";
		lines.push(`  ${label}: ${w.percent}% (${status})${resets ? `, ${resets}` : ""}`);
	}
	return lines.join("\n");
}

/** Whether this request explicitly asks to bypass the host-side cache. */
function wantsRefresh(req) {
	try {
		return new URL(req.url ?? "", "http://localhost").searchParams.get("refresh") === "1";
	} catch {
		return false;
	}
}

/**
 * @param {import('@deepseek-ai/cordis').Context} ctx
 * @param {Record<string, unknown>} config - the resolved plugin config
 *   (validated against the exported `Config` schema; schema defaults applied).
 *   DSH 2.x hands this in directly — the loader owns the schema, the profile
 *   patch (or the migrated legacy settings.yaml) supplies overrides, and
 *   volatile values arrive as live refs the settings page updates in place.
 */
export function apply(ctx, config = {}) {
	const readConfig = () => {
		const own = unwrap(config);
		const localeEntry = liveEntryConfig(ctx, LOCALE_ENTRY_SOURCES) ?? {};
		const preference = unwrap(localeEntry.preference);
		const cacheMs = unwrap(own.cacheMs);
		const refreshMs = unwrap(own.refreshMs);
		const modelsCacheMs = unwrap(own.modelsCacheMs);
		const requestTimeoutMs = unwrap(own.requestTimeoutMs);
		const rawBaseUrl = nonEmptyString(unwrap(own.baseUrl)) ?? DEFAULT_BASE_URL;
		// Users who never edited the gateway kept the old constant implicitly.
		// Move that exact legacy default to the documented endpoint; a custom
		// URL is preserved verbatim.
		const baseUrl = normalizeUrl(rawBaseUrl) === normalizeUrl(LEGACY_GATEWAY_URL) ? DEFAULT_BASE_URL : rawBaseUrl;
		return {
			apiKeyEnv: unwrap(own.apiKeyEnv) ?? DEFAULT_API_KEY_ENV,
			// A secret typed into a settings form may arrive as a literal; it is
			// normally written to the credential store instead (see inspectKey),
			// so this stays a last-resort source and is never echoed back.
			apiKey: nonEmptyString(unwrap(own.apiKey)) ?? null,
			baseUrl,
			cacheMs: typeof cacheMs === "number" ? cacheMs : DEFAULT_CACHE_MS,
			refreshMs: typeof refreshMs === "number" ? Math.max(15_000, refreshMs) : DEFAULT_REFRESH_MS,
			modelsCacheMs: typeof modelsCacheMs === "number" ? Math.max(60_000, modelsCacheMs) : MODELS_CACHE_MS,
			requestTimeoutMs: typeof requestTimeoutMs === "number" ? Math.min(120_000, Math.max(1_000, requestTimeoutMs)) : DEFAULT_REQUEST_TIMEOUT_MS,
			injectSessionHeader: unwrap(own.injectSessionHeader) !== false,
			showModels: unwrap(own.showModels) !== false,
			showDiagnostics: unwrap(own.showDiagnostics) === true,
			// DSH's own locale preference (live entry config); absent falls
			// back to zh (the browser decides when the user never picked).
			locale: typeof preference === "string" ? preference : "zh"
		};
	};
	// The settings namespace is the entry id the loader mounted us under;
	// `namespace` is only the conventional fallback. Prefer the fiber's own
	// entry (available before the loader scan settles), then the live entry.
	let settingsNs = namespace;
	try {
		settingsNs = nonEmptyString(ctx.fiber?.entry?.options?.id)
			?? entryNamespace(liveEntry(ctx, [namespace, name]))
			?? namespace;
	} catch {
		settingsNs = namespace;
	}

	// ── runtime x-opencode-session injection ───────────────────────────────
	// The GO gateway rejects chat-completion requests without
	// `x-opencode-session` (HTTP 400 MissingSessionID) when the installed pi-ai
	// build does not add it itself. Instead of patching DSH's installed files
	// (wiped by every upgrade), wrap globalThis.fetch once and stand on the
	// official `llm/stream` waterfall to learn the per-call harness session id,
	// so every GO gateway request carries the real, per-conversation session id
	// (see lib/opencode-session.js). The gateway base is resolved from the
	// called provider's OWN live config — the `llm-pi-ai` entry's
	// `providers.<route>.baseURL` — so no host names are ever hard-coded, and
	// other providers are untouched (the fetch wrapper only fires when the URL
	// matches that call's base).
	// The wrapper is installed unconditionally so the settings switch can be
	// turned on later without re-applying the plugin; the `llm/stream` handler
	// below decides per call whether to attach a session context.
	patchFetch();
	ctx.on("llm/stream", (options, next) => {
		const info = {
			provider: options.provider ?? null,
			hasSessionId: options.sessionId !== void 0,
			base: null,
			baseFrom: /** @type {"settings" | "config" | null} */ (null)
		};
		if (options.sessionId === void 0) {
			recordStream(info);
			return next();
		}
		const current = readConfig();
		if (!current.injectSessionHeader) {
			// Hot config: turning the switch off stops the injection on the next
			// stream without re-applying the plugin; the fetch wrapper stays
			// installed but receives no session context.
			recordStream(info);
			return next();
		}
		const providers = unwrap(liveEntryConfig(ctx, PI_AI_ENTRY_SOURCES)?.providers);
		const configured = providers?.[options.provider]?.baseURL;
		const base = typeof configured === "string" && configured.length > 0 ? configured : current.baseUrl;
		info.base = typeof base === "string" ? base : null;
		info.baseFrom = typeof configured === "string" && configured.length > 0 ? "settings" : "config";
		recordStream(info);
		if (typeof base !== "string" || base.length === 0) return next();
		return withSession(next(), { sessionId: String(options.sessionId), base });
	});

	// Host-side cache: one in-flight promise + a TTL, so several open tabs or
	// the command never hammer the gateway. Keyed by the resolved literal so a
	// key change is observed immediately; `?refresh=1` bypasses it.
	/** @type {{ at: number, key: string | null, baseUrl: string, promise: Promise<unknown> } | null} */
	let quotaCache = null;
	/**
	 * @param {string | null} key
	 * @param {boolean} force
	 * @param {any} keyStatus
	 */
	const quotaOnce = (key, force, keyStatus) => {
		const now = Date.now();
		const config = readConfig();
		if (!force && quotaCache !== null && quotaCache.key === key && quotaCache.baseUrl === config.baseUrl && now - quotaCache.at < config.cacheMs) {
			return quotaCache.promise;
		}
		const promise = (async () => {
			if (key === null || key.length === 0) throw new Error(missingKeyMessage(config.locale, keyStatus));
			return await fetchUsage(config.baseUrl, key, config.requestTimeoutMs);
		})();
		quotaCache = { at: now, key, baseUrl: config.baseUrl, promise };
		promise.catch(() => { if (quotaCache?.promise === promise) quotaCache = null; });
		return promise;
	};

	// Model catalog cache: the models list changes far less often than usage,
	// and several open tabs should share one upstream read. Keyed by key and
	// base so a credential/endpoint change is observed immediately.
	/** @type {{ at: number, key: string | null, baseUrl: string, promise: Promise<any> } | null} */
	let modelsCache = null;
	/**
	 * @param {string} key
	 * @param {string} baseUrl
	 * @param {boolean} force
	 */
	const modelsOnce = (key, baseUrl, force) => {
		const now = Date.now();
		const current = readConfig();
		if (!force && modelsCache !== null && modelsCache.key === key && modelsCache.baseUrl === baseUrl && now - modelsCache.at < current.modelsCacheMs) {
			return modelsCache.promise;
		}
		const promise = fetchModels(baseUrl, key, current.requestTimeoutMs);
		modelsCache = { at: now, key, baseUrl, promise };
		promise.catch(() => { if (modelsCache?.promise === promise) modelsCache = null; });
		return promise;
	};

	const handleUsage = async (req, res) => {
		res.setHeader("content-type", "application/json; charset=utf-8");
		res.setHeader("cache-control", "no-store");
		const config = readConfig();
		/** @type {any} */
		let keyStatus = null;
		/** @type {string | null} */
		let key = null;
		try {
			const inspected = await inspectKey(ctx, config);
			keyStatus = decorateStatus(inspected.status, ctx, config, settingsNs);
			key = inspected.key;
		} catch (cause) {
			console.error("dsh-opencode-go-quota-settings: key inspection failed", cause);
			// A status read must never turn a quota request into a blank 500.
			// The missing-key diagnostic still names every place to configure.
			keyStatus = decorateStatus({
				configured: false,
				ref: null,
				source: null,
				fingerprint: null,
				targetRef: config.apiKeyEnv,
				writable: true,
				baseUrl: config.baseUrl,
				model: null,
				candidates: []
			}, ctx, config, settingsNs);
		}
		try {
			const data = await quotaOnce(key, wantsRefresh(req), keyStatus);
			// The quota proxy is not an account lookup. Do not pass identity data through it.
			const usage = Object.fromEntries(["rolling", "weekly", "monthly"].flatMap(name => {
				const window = data?.usage?.[name];
				if (!Number.isFinite(window?.percent)) return [];
				return [[name, { percent: window.percent, status: typeof window.status === "string" ? window.status : undefined,
					resetsAt: typeof window.resetsAt === "string" ? window.resetsAt : undefined }]];
			}));
			res.end(JSON.stringify({
				usage,
				key: keyStatus,
				sessionHeader: { active: config.injectSessionHeader, count: sessionHeaderCount(), diag: sessionDiag() }
			}));
		} catch (error) {
			res.statusCode = 502;
			res.end(JSON.stringify({
				error: error instanceof Error ? error.message : String(error),
				key: keyStatus
			}));
		}
	};

	const handleModels = async (req, res) => {
		res.setHeader("content-type", "application/json; charset=utf-8");
		res.setHeader("cache-control", "no-store");
		const config = readConfig();
		/** @type {any} */
		let keyStatus = null;
		/** @type {string | null} */
		let key = null;
		try {
			const inspected = await inspectKey(ctx, config);
			keyStatus = decorateStatus(inspected.status, ctx, config, settingsNs);
			key = inspected.key;
		} catch {
			keyStatus = null;
		}
		if (key === null) {
			res.statusCode = 502;
			res.end(JSON.stringify({
				error: missingKeyMessage(config.locale, keyStatus),
				key: keyStatus
			}));
			return;
		}
		try {
			const data = await modelsOnce(key, config.baseUrl, wantsRefresh(req));
			const modelConfig = readModelConfig(ctx);
			const route = modelConfig.route;
			const profile = asRecord(modelConfig.profile) ?? {};
			const allow = readAllowList();
			const hasList = allow !== null;
			const chatModels = data.models.filter(model => model.type === "chat");
			const chatIds = new Set(chatModels.map(model => model.id));
			let enabled;
			if (hasList) {
				enabled = allow.filter(id => chatIds.has(id));
			} else {
				// Before the first save the route serves the installed pi-ai
				// catalog. Report those rows as enabled so the switches match the
				// picker; every chat row is nevertheless selectable now.
				const served = await servedIds(route);
				enabled = chatModels.filter(model => served.has(model.id)).map(model => model.id);
			}
			const desired = new Map(chatModels.map(model => [model.id, buildDshModelProfile(model)]));
			const stored = Array.isArray(profile.models) ? profile.models : [];
			const staleIds = hasList ? allow.filter(id => {
				const wanted = desired.get(id);
				if (wanted === undefined) return false;
				const saved = stored.find(entry => asRecord(entry)?.id === id);
				return !profileCovers(saved, wanted);
			}) : [];
			const routeManaged = profile.api === MANAGED_MODEL_API && normalizeUrl(profile.baseURL) === normalizeUrl(MANAGED_MODEL_BASE_URL);
			const missingIds = hasList ? allow.filter(id => !chatIds.has(id)) : [];
			const stale = hasList && (staleIds.length > 0 || missingIds.length > 0 || !routeManaged);
			/** @type {Record<string, number>} */
			const counts = { total: data.models.length, chat: chatModels.length, decision: 0, embedding: 0, other: 0 };
			for (const model of data.models) {
				if (model.type === "decision") counts.decision += 1;
				else if (model.type === "embedding") counts.embedding += 1;
				else if (model.type !== "chat") counts.other += 1;
			}
			const models = data.models.map(model => ({
				...model,
				// DSH's chat route can serve every live chat row through the
				// managed, translated Chat Completions profile. Decision and
				// embedding rows stay visible for reference but are not chat
				// selectable.
				dshId: model.id,
				servable: model.type === "chat"
			}));
			res.end(JSON.stringify({
				...data,
				models,
				key: keyStatus,
				route,
				allowList: hasList,
				enabled,
				stale,
				staleIds,
				missingIds,
				counts,
				managedRoute: {
					api: typeof profile.api === "string" ? profile.api : null,
					baseURL: typeof profile.baseURL === "string" ? profile.baseURL : null,
					expectedApi: MANAGED_MODEL_API,
					expectedBaseURL: MANAGED_MODEL_BASE_URL
				}
			}));
		} catch (error) {
			res.statusCode = 502;
			res.end(JSON.stringify({
				error: error instanceof Error ? error.message : String(error),
				key: keyStatus
			}));
		}
	};

	/** The route's explicit model allowlist from the live pi-ai config, or null. */
	const readAllowList = () => {
		const list = readModelConfig(ctx).profile?.models;
		if (!Array.isArray(list) || list.length === 0) return null;
		return list.map(entry => nonEmptyString(entry?.id)).filter(Boolean);
	};

	/**
	 * Ids the host currently serves on this route (the picker's universe).
	 * Cached for ten minutes; failures read as an empty set rather than
	 * blocking the manager.
	 */
	/** @type {{ at: number, route: string, ids: Set<string> } | null} */
	let servedCache = null;
	const servedIds = async (route) => {
		const now = Date.now();
		if (servedCache !== null && servedCache.route === route && now - servedCache.at < 600_000) return servedCache.ids;
		let listed = [];
		try {
			listed = await ctx.llm.listModels(route);
		} catch {
			listed = [];
		}
		const ids = new Set(listed.map(entry => entry?.id).filter(id => typeof id === "string"));
		servedCache = { at: now, route, ids };
		return ids;
	};

	/**
	 * Write a complete, live-derived model catalog through the official
	 * settings service. DSH 0.3 profiles a whole route with one `api` and
	 * `baseURL`; the managed values select the gateway's documented
	 * translation to OpenAI Chat Completions. `stored` model entries that were
	 * only `{ id }` cannot add a model the installed pi-ai does not know, so
	 * saving always replaces the list with self-contained profiles.
	 * @param {string[]} enabled
	 * @param {{ models: any[] }} catalog
	 */
	const applyManagedRoute = async (enabled, catalog) => {
		const settingsService = ctx.settings;
		const model = readModelConfig(ctx);
		const profile = asRecord(model.profile) ?? {};
		const ns = model.settingsNs;
		if (typeof ns !== "string" || ns.length === 0) throw new Error("模型路由的设置命名空间不可用");
		if (typeof settingsService?.mutate !== "function") throw new Error("设置服务不可用，请在网页版修改");
		if (profile.api !== undefined && profile.api !== MANAGED_MODEL_API) {
			throw new Error(`该路由已手动指定 api=${String(profile.api)}，已被本插件保留；请恢复为 ${MANAGED_MODEL_API} 后再同步`);
		}
		if (profile.baseURL !== undefined && normalizeUrl(profile.baseURL) !== normalizeUrl(MANAGED_MODEL_BASE_URL)) {
			throw new Error(`该路由已自定义模型端点 ${String(profile.baseURL)}，已被本插件保留；请先恢复默认端点再同步`);
		}
		const desired = buildManagedRoute(catalog.models, enabled);
		const row = settingsService.describe().find(entry => entry.ns === ns);
		const ops = [
			{ op: "set", path: ["providers", model.route, "api"], value: desired.api },
			{ op: "set", path: ["providers", model.route, "baseURL"], value: desired.baseURL },
			{ op: "set", path: ["providers", model.route, "models"], value: desired.models },
			// `models` and `modelOverrides` cannot coexist; the managed list wins.
			{ op: "unset", path: ["providers", model.route, "modelOverrides"] }
		];
		await settingsService.mutate(ns, ops, row?.revision);
		// The App refreshes its model picker on this event; the settings write
		// alone reaches the server catalog but leaves an open picker stale.
		try {
			ctx.emit("llm/adapters-updated");
		} catch {
			// An older host without the event: the catalog still updates.
		}
		return desired;
	};

	const handleModelsSave = async (req, res) => {
		res.setHeader("content-type", "application/json; charset=utf-8");
		res.setHeader("cache-control", "no-store");
		try {
			const body = await readJsonBody(req, 64 * 1024);
			const config = readConfig();
			let keyStatus = null;
			let key = null;
			try {
				const inspected = await inspectKey(ctx, config);
				keyStatus = decorateStatus(inspected.status, ctx, config, settingsNs);
				key = inspected.key;
			} catch {
				key = null;
			}
			if (key === null) {
				res.statusCode = 502;
				res.end(JSON.stringify({ error: missingKeyMessage(config.locale, keyStatus), key: keyStatus }));
				return;
			}
			// Saving is a deliberate catalog operation: always read the live
			// catalog rather than writing metadata that may be five minutes old.
			const catalog = await modelsOnce(key, config.baseUrl, true);
			let ids;
			if (body?.restore === true) {
				ids = catalog.models.filter(model => model.type === "chat").map(model => model.id);
			} else {
				if (!Array.isArray(body?.enabled)) throw new Error("请求格式不对");
				ids = [...new Set(body.enabled.filter(id => typeof id === "string" && id.length > 0 && id.length < 200))].slice(0, 200);
				if (ids.length === 0) throw new Error("至少要保留一个模型");
			}
			const desired = await applyManagedRoute(ids, catalog);
			servedCache = null;
			res.end(JSON.stringify({
				ok: true,
				allowList: true,
				enabled: ids,
				modelsCount: desired.models.length,
				api: desired.api,
				baseURL: desired.baseURL
			}));
		} catch (error) {
			res.statusCode = 400;
			res.end(JSON.stringify({ error: error instanceof Error ? error.message : String(error) }));
		}
	};

	const keyCheckHandler = createKeyCheckHandler((req, peer) => authorizeKeyCheck(ctx.get("connection"), req, peer), readJsonBody);
	ctx.effect(() => ctx.webServer.register({
		kind: "exact",
		path: "/dsh-opencode-go-quota-settings/validate-key",
		// Pass the Peer the carrier admitted (0.2.2+); older carriers pass none and
		// the authorize callback falls back to its own admission check.
		handler: (req, res, peer) => keyCheckHandler(req, res, peer)
	}), "OpenCode Go key validation route");

	// Same-origin routes the browser widget polls.
	ctx.effect(() => ctx.webServer.register({
		kind: "exact",
		path: "/dsh-opencode-go-quota-settings/usage",
		handler: handleUsage
	}), "OpenCode Go usage route");
	ctx.effect(() => ctx.webServer.register({
		kind: "exact",
		path: "/dsh-opencode-go-quota-settings/models",
		handler: (req, res) => (req.method === "POST" ? handleModelsSave(req, res) : handleModels(req, res))
	}), "OpenCode Go models route");

	// ── browser widget ─────────────────────────────────────────────────────
	// DSH 2.x composes the widget through the official client-modules scan:
	// this package's `dsh.client` declaration and `exports["./client"]` are
	// picked up per loader entry, the bundle is served from the /plugins combo
	// routes, and its boot-graph row lands in the `window.__DSH_BOOT__`
	// manifest by the host itself. The 1.x mechanism (self-hosted bundle route
	// + `webServer.tapIndex` row injection) was removed: it wrote into the old
	// array-shaped boot manifest, which 2.x replaced with a `{ rev, entries,
	// batches }` object — hand-appending a row there would fail the boot
	// parser, and the client-modules scanner already does this for any
	// installation location.

	// Chat command so the numbers are reachable from a conversation too.
	ctx.commands.register({
		name: "opencode-go-quota",
		description: "show OpenCode GO plan usage (rolling/weekly/monthly windows)",
		handler: async () => {
			try {
				const config = readConfig();
				const inspected = await inspectKey(ctx, config);
				const data = await quotaOnce(inspected.key, true, inspected.status);
				const text = renderUsageText(data, config.locale);
				return { kind: "success", text };
			} catch (error) {
				return { kind: "error", text: error instanceof Error ? error.message : String(error) };
			}
		}
	});

	// ── own settings page ─────────────────────────────────────────────────
	// Same policy as the Command Code provider and Prime Memory: this package
	// ships its own settings page (the React `settings.section` above), which is
	// the one surface that can show quota, key state and the model catalog
	// together. Asking the host not to also generate a form from the schema
	// makes the App open the plugin's own page instead of a flat field list.
	// The schema stays declared (the page writes through that namespace), and
	// hosts without the presentation API keep the generated form.
	ctx.inject(["settings"], (settingsCtx) => {
		settingsCtx.effect(() => {
			const service = settingsCtx.get("settings");
			return service?.configure?.({ auto: false }, ctx.fiber) ?? (() => {});
		}, "dsh-opencode-go-quota-settings: own settings page");
	});
}

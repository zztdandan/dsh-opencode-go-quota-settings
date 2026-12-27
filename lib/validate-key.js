import { createHash } from "node:crypto";

const USAGE_URL = "https://opencode.ai/inference/go/v1/usage";
const MAX_KEY_LENGTH = 512;

function normalizeKey(value) {
	if (typeof value !== "string" || value.length > MAX_KEY_LENGTH) return null;
	const key = value.trim();
	return /^[\x21-\x7e]+$/.test(key) && !/^(?:[\w]+\s*=|bearer\b|["'`])/i.test(key) ? key : null;
}

function accountLabel(data, key) {
	const name = [data.account?.displayName, data.account?.name, data.user?.displayName, data.user?.name,
		data.accountName, data.account_name, data.userName, data.user_name, data.name];
	const email = [data.account?.email, data.user?.email, data.accountEmail, data.account_email,
		data.userEmail, data.user_email, data.email];
	for (const candidate of [...name, ...email]) {
		if (typeof candidate !== "string") continue;
		const label = candidate.trim();
		if (label && label.length <= 120 && !/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(label) && !label.includes(key)) return label;
	}
	return null;
}

/** Probe the official Go usage API and project optional account metadata without returning the key. */
export async function checkKey(value, request = globalThis.fetch) {
	const key = normalizeKey(value);
	if (key === null) return { status: 400, code: "invalid_format" };
	try {
		const response = await request(USAGE_URL, {
			headers: { Authorization: `Bearer ${key}`, Accept: "application/json" },
			redirect: "error",
			signal: AbortSignal.timeout(12_000)
		});
		if (!response.ok) {
			await response.body?.cancel();
			if (response.status === 401 || response.status === 403) return { status: 422, code: "invalid_key" };
			if (response.status === 429) return { status: 429, code: "rate_limited" };
			return { status: 502, code: "unavailable" };
		}
		const data = await response.json().catch(() => null);
		if (!["rolling", "weekly", "monthly"].every(name => Number.isFinite(data?.usage?.[name]?.percent))) {
			return { status: 502, code: "invalid_response" };
		}
		return { status: 200, ok: true, fingerprint: createHash("sha256").update(key).digest("hex").slice(0, 12), label: accountLabel(data, key) };
	} catch {
		return { status: 502, code: "unavailable" };
	}
}

/**
 * Owner gate for the key-check route across carrier generations.
 *
 * DSH 0.2.2+ authenticates a Web route before its handler and passes the admitted
 * Peer, so the identity is already established. DSH 0.2.1 and older call the
 * handler with `(req, res)` and authenticate nothing, so the route checks the
 * request through the connection service itself. A carrier failure returns 403
 * instead of escaping as the WebServer's empty 400.
 */
export function authorizeKeyCheck(connection, req, peer) {
	if (peer !== undefined) return peer?.principal?.kind === "owner" ? undefined : 403;
	if (typeof connection?.admit !== "function") return 503;
	try {
		const admission = connection.admit({
			headers: req?.headers ?? {},
			method: req?.method,
			url: new URL(req?.url ?? "/", "http://dsh.invalid"),
			transport: "http",
			socket: req?.socket
		});
		return admission?.rejection ?? (admission?.peer?.principal?.kind === "owner" ? undefined : 403);
	} catch {
		return 403;
	}
}

/** Accept a same-origin authenticated browser request and return only sanitized validation results. */
export function createKeyCheckHandler(authorize, readJsonBody, check = checkKey) {
	let pending = 0;
	return async (req, res, peer) => {
		res.setHeader("content-type", "application/json; charset=utf-8");
		res.setHeader("cache-control", "no-store");
		const send = ({ status, ...body }) => {
			res.statusCode = status;
			res.end(JSON.stringify(body));
		};
		const rejection = authorize(req, peer);
		if (rejection !== undefined) return send({ status: rejection, code: "not_allowed" });
		if (req.method !== "POST") {
			res.setHeader("allow", "POST");
			return send({ status: 405, code: "not_allowed" });
		}
		if (req.headers["x-opencode-go-key-check"] !== "1" || !/^application\/json(?:\s*;|$)/i.test(req.headers["content-type"] ?? "")) {
			return send({ status: 403, code: "not_allowed" });
		}
		if (pending >= 4) return send({ status: 429, code: "rate_limited" });
		pending++;
		try {
			const body = await readJsonBody(req, 4096).catch(() => null);
			send(await check(body?.key));
		} finally {
			pending--;
		}
	};
}

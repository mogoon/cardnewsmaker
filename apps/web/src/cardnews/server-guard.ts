import { getCloudflareContext } from "@opennextjs/cloudflare";

/**
 * Abuse guard for the AI proxy routes.
 *
 * The routes forward to paid APIs. With a user's own key the caller spends
 * their own quota; with the server's key (Worker secret) they would spend the
 * site owner's, so:
 *  - every request is rate limited per client IP (Workers rate limit binding), and
 *  - the server key is only used for same-origin browser requests, so other
 *    sites cannot make their visitors' browsers call it.
 * Scripted callers can still forge headers, which is what the per-IP limit is
 * for; keep server keys unset unless that exposure is acceptable.
 */

interface RateLimiter {
	limit(options: { key: string }): Promise<{ success: boolean }>;
}

function getLimiter(): RateLimiter | null {
	try {
		const env = getCloudflareContext().env as unknown as Record<string, unknown>;
		const limiter = env.CARDNEWS_AI_LIMITER as RateLimiter | undefined;
		return limiter && typeof limiter.limit === "function" ? limiter : null;
	} catch {
		// `next dev` without the Cloudflare context: no binding, no limit
		return null;
	}
}

export async function checkAiRateLimit(request: Request): Promise<Response | null> {
	const limiter = getLimiter();
	if (!limiter) return null;
	const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
	const { success } = await limiter.limit({ key: ip });
	if (success) return null;
	return Response.json(
		{ error: "요청이 너무 많습니다. 잠시 후 다시 시도하세요." },
		{ status: 429, headers: { "retry-after": "60" } },
	);
}

/** Browsers send Sec-Fetch-Site; only same-origin pages may use the server key. */
export function isSameOriginBrowserRequest(request: Request): boolean {
	return request.headers.get("sec-fetch-site") === "same-origin";
}

/**
 * Picks the API key for a request: the caller's own key, or the server key
 * for same-origin requests only. Returns null when neither applies.
 */
export function resolveApiKey({
	request,
	userKeyHeader,
	serverKey,
}: {
	request: Request;
	userKeyHeader: string;
	serverKey: string | undefined;
}): string | null {
	const userKey = request.headers.get(userKeyHeader)?.trim();
	if (userKey) return userKey;
	if (serverKey && isSameOriginBrowserRequest(request)) return serverKey;
	return null;
}

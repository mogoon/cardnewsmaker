import type { CardTone, GeneratedDeck } from "./types";

const ANTHROPIC_KEY_STORAGE = "cardnews:anthropic-key";
const GEMINI_KEY_STORAGE = "cardnews:gemini-key";

export class CardNewsApiError extends Error {
	constructor(
		message: string,
		readonly isQuota = false,
	) {
		super(message);
	}
}

function readStorage({ key }: { key: string }): string {
	try {
		return localStorage.getItem(key) ?? "";
	} catch {
		return "";
	}
}

function writeStorage({ key, value }: { key: string; value: string }) {
	try {
		if (value) localStorage.setItem(key, value);
		else localStorage.removeItem(key);
	} catch {
		// storage unavailable (private mode); keys then only live for the session
	}
}

export function getUserApiKeys() {
	return {
		anthropic: readStorage({ key: ANTHROPIC_KEY_STORAGE }),
		gemini: readStorage({ key: GEMINI_KEY_STORAGE }),
	};
}

export function setUserApiKeys({
	anthropic,
	gemini,
}: {
	anthropic: string;
	gemini: string;
}) {
	writeStorage({ key: ANTHROPIC_KEY_STORAGE, value: anthropic.trim() });
	writeStorage({ key: GEMINI_KEY_STORAGE, value: gemini.trim() });
}

async function postJson<T>({
	url,
	body,
	headers,
}: {
	url: string;
	body: unknown;
	headers: Record<string, string>;
}): Promise<T> {
	const response = await fetch(url, {
		method: "POST",
		headers: { "content-type": "application/json", ...headers },
		body: JSON.stringify(body),
	});
	const data = await response.json().catch(() => null);
	if (!response.ok) {
		throw new CardNewsApiError(
			data?.error ?? `요청 실패 (${response.status})`,
			Boolean(data?.quota),
		);
	}
	return data as T;
}

export function generateDeck({
	topic,
	count,
	tone,
	withImagePrompts,
}: {
	topic: string;
	count: number;
	tone: CardTone;
	withImagePrompts: boolean;
}): Promise<GeneratedDeck> {
	const { anthropic } = getUserApiKeys();
	return postJson<GeneratedDeck>({
		url: "/api/cardnews/text",
		body: { topic, count, tone, withImagePrompts },
		headers: anthropic ? { "x-anthropic-key": anthropic } : {},
	});
}

export async function generateImage({
	prompt,
	aspectRatio,
}: {
	prompt: string;
	aspectRatio: string;
}): Promise<string> {
	const { gemini } = getUserApiKeys();
	const result = await postJson<{ dataUrl: string }>({
		url: "/api/cardnews/image",
		body: { prompt, aspectRatio },
		headers: gemini ? { "x-gemini-key": gemini } : {},
	});
	return result.dataUrl;
}

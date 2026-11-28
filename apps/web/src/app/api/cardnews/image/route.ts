import { z } from "zod";
import { webEnv } from "@/env/web";
import { checkAiRateLimit, resolveApiKey } from "@/cardnews/server-guard";

const GEMINI_IMAGE_MODEL = "gemini-2.5-flash-image";
const MAX_RETRIES = 3;
// the data URL is rendered and stored by the client: accept image payloads only
const ALLOWED_IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

const requestSchema = z.object({
	prompt: z.string().trim().min(1).max(4000),
	aspectRatio: z.enum(["1:1", "3:4", "9:16"]),
});

function wait({ ms }: { ms: number }) {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function POST(request: Request) {
	const limited = await checkAiRateLimit(request);
	if (limited) return limited;

	const apiKey = resolveApiKey({
		request,
		userKeyHeader: "x-gemini-key",
		serverKey: webEnv.GEMINI_API_KEY,
	});
	if (!apiKey) {
		return Response.json(
			{ error: "Gemini API 키가 설정되지 않았습니다." },
			{ status: 400 },
		);
	}

	const parsed = requestSchema.safeParse(await request.json().catch(() => null));
	if (!parsed.success) {
		return Response.json({ error: "잘못된 요청입니다." }, { status: 400 });
	}
	const { prompt, aspectRatio } = parsed.data;

	const body = JSON.stringify({
		contents: [{ parts: [{ text: prompt }] }],
		generationConfig: {
			responseModalities: ["IMAGE"],
			imageConfig: { aspectRatio },
		},
	});

	for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
		const upstream = await fetch(
			`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_IMAGE_MODEL}:generateContent`,
			{
				method: "POST",
				headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
				body,
			},
		);
		const data = await upstream.json().catch(() => null);

		if (upstream.status === 429) {
			const message: string = data?.error?.message ?? "";
			if (message.includes("limit: 0")) {
				return Response.json(
					{ error: "Gemini 무료 쿼터가 소진되었습니다.", quota: true },
					{ status: 429 },
				);
			}
			if (attempt < MAX_RETRIES) {
				await wait({ ms: Math.min(2000 * (attempt + 1), 5000) });
				continue;
			}
			return Response.json(
				{ error: "Gemini 요청 한도를 초과했습니다. 잠시 후 다시 시도하세요.", quota: true },
				{ status: 429 },
			);
		}

		if (!upstream.ok) {
			return Response.json(
				{ error: data?.error?.message ?? `Gemini 오류 (${upstream.status})` },
				{ status: upstream.status },
			);
		}

		const parts: Array<{ inlineData?: { mimeType: string; data: string } }> =
			data?.candidates?.[0]?.content?.parts ?? [];
		const image = parts.find((part) => part.inlineData)?.inlineData;
		if (!image || !ALLOWED_IMAGE_TYPES.has(image.mimeType) || !BASE64.test(image.data)) {
			return Response.json(
				{ error: "이미지가 생성되지 않았습니다." },
				{ status: 502 },
			);
		}

		return Response.json({
			dataUrl: `data:${image.mimeType};base64,${image.data}`,
		});
	}

	return Response.json({ error: "이미지 생성 실패" }, { status: 502 });
}

import { z } from "zod";
import { webEnv } from "@/env/web";
import { checkAiRateLimit, resolveApiKey } from "@/cardnews/server-guard";
import { buildDeckPrompt, buildDeckTool } from "@/cardnews/prompts";

const requestSchema = z.object({
	topic: z.string().trim().min(1).max(500),
	count: z.number().int().min(1).max(12),
	tone: z.enum(["informative", "inspiring", "casual", "professional"]),
	withImagePrompts: z.boolean(),
});

const deckSchema = z.object({
	slides: z
		.array(
			z.object({
				title: z.string(),
				body: z.string(),
				imagePrompt: z.string().optional(),
			}),
		)
		.min(1),
	hashtags: z.array(z.string()).default([]),
	caption: z.string().default(""),
});

export async function POST(request: Request) {
	const limited = await checkAiRateLimit(request);
	if (limited) return limited;

	const apiKey = resolveApiKey({
		request,
		userKeyHeader: "x-anthropic-key",
		serverKey: webEnv.ANTHROPIC_API_KEY,
	});
	if (!apiKey) {
		return Response.json(
			{ error: "Anthropic API 키가 설정되지 않았습니다." },
			{ status: 400 },
		);
	}

	const parsed = requestSchema.safeParse(await request.json().catch(() => null));
	if (!parsed.success) {
		return Response.json({ error: "잘못된 요청입니다." }, { status: 400 });
	}
	const { topic, count, tone, withImagePrompts } = parsed.data;

	const tool = buildDeckTool({ withImagePrompts });
	const upstream = await fetch("https://api.anthropic.com/v1/messages", {
		method: "POST",
		headers: {
			"content-type": "application/json",
			"x-api-key": apiKey,
			"anthropic-version": "2023-06-01",
		},
		body: JSON.stringify({
			model: webEnv.ANTHROPIC_MODEL,
			max_tokens: 4000,
			tools: [tool],
			tool_choice: { type: "tool", name: tool.name },
			messages: [
				{
					role: "user",
					content: buildDeckPrompt({ topic, count, tone, withImagePrompts }),
				},
			],
		}),
	});

	const data = await upstream.json().catch(() => null);
	if (!upstream.ok) {
		return Response.json(
			{
				error:
					data?.error?.message ?? `Anthropic API 오류 (${upstream.status})`,
			},
			{ status: upstream.status },
		);
	}

	const toolUse = data?.content?.find(
		(block: { type: string }) => block.type === "tool_use",
	);
	const deck = deckSchema.safeParse(toolUse?.input);
	if (!deck.success) {
		return Response.json(
			{ error: "AI 응답 형식이 올바르지 않습니다." },
			{ status: 502 },
		);
	}

	return Response.json({
		...deck.data,
		slides: deck.data.slides.map((slide) => ({
			...slide,
			body: slide.body.replace(/\\n/g, "\n"),
		})),
	});
}

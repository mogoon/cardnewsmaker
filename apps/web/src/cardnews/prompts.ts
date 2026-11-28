import type { CardImageStyle, CardTone } from "./types";

const TONE_INSTRUCTIONS: Record<CardTone, string> = {
	informative: "정보 전달형, 명확하고 구조적으로",
	inspiring: "영감을 주는 감성적인",
	casual: "친근하고 편안한 일상",
	professional: "전문적이고 비즈니스적인",
};

export function buildDeckPrompt({
	topic,
	count,
	tone,
	withImagePrompts,
}: {
	topic: string;
	count: number;
	tone: CardTone;
	withImagePrompts: boolean;
}): string {
	return [
		"인스타그램 카드뉴스를 만들어줘.",
		`주제: ${topic}`,
		`슬라이드 수: ${count}장 (첫 장은 시선을 끄는 표지, 마지막 장은 요약 또는 행동 유도)`,
		`톤: ${TONE_INSTRUCTIONS[tone]}`,
		"각 슬라이드 제목은 20자 이내, 본문은 2~4줄 70자 이내로 줄바꿈(\\n)을 넣어 작성해.",
		"해시태그 10개와 2~3문장짜리 게시물 캡션도 작성해.",
		withImagePrompts
			? "각 슬라이드마다 배경 이미지 생성용 영어 프롬프트(imagePrompt)도 작성해. 글자가 잘 보이도록 여백이 넉넉하고 단순한 장면이어야 해."
			: "",
		"결과는 반드시 create_card_deck 도구로 제출해.",
	]
		.filter(Boolean)
		.join("\n");
}

export function buildDeckTool({
	withImagePrompts,
}: {
	withImagePrompts: boolean;
}) {
	const slideProperties: Record<string, unknown> = {
		title: { type: "string", description: "슬라이드 제목 (20자 이내)" },
		body: { type: "string", description: "본문 (줄바꿈은 \\n)" },
	};
	const required = ["title", "body"];
	if (withImagePrompts) {
		slideProperties.imagePrompt = {
			type: "string",
			description: "English prompt for the background image",
		};
		required.push("imagePrompt");
	}

	return {
		name: "create_card_deck",
		description: "Submit the generated Instagram card news deck.",
		input_schema: {
			type: "object",
			properties: {
				slides: {
					type: "array",
					items: { type: "object", properties: slideProperties, required },
				},
				hashtags: { type: "array", items: { type: "string" } },
				caption: { type: "string" },
			},
			required: ["slides", "hashtags", "caption"],
		},
	};
}

const IMAGE_STYLE_TEMPLATES: Record<CardImageStyle, (theme: string) => string> =
	{
		"photo-scene": (t) =>
			`A stunning professional photograph of a scene related to: ${t}. Vivid colors, natural lighting, cinematic composition.`,
		"photo-object": (t) =>
			`A professional product or food photograph related to: ${t}. Close-up, shallow depth of field, studio lighting, rich textures.`,
		"photo-person": (t) =>
			`A lifestyle photograph of a person in a setting related to: ${t}. Natural pose, warm lighting, authentic candid moment.`,
		illustration: (t) =>
			`A colorful detailed digital illustration depicting: ${t}. Storybook quality, expressive and engaging.`,
		flat: (t) =>
			`A clean flat design illustration with simple icons and shapes representing: ${t}. Bold colors, geometric forms, modern infographic style.`,
		watercolor: (t) =>
			`A watercolor painting of: ${t}. Soft brush strokes, flowing colors, dreamy fine-art atmosphere.`,
		gradient: (t) =>
			`An abstract gradient background inspired by: ${t}. Smooth color transitions, subtle geometric patterns, modern and sleek.`,
		minimal: (t) =>
			`A minimalist background with subtle textures inspired by: ${t}. Soft muted colors, plenty of negative space.`,
	};

export function buildImagePrompt({
	style,
	theme,
}: {
	style: CardImageStyle;
	theme: string;
}): string {
	const template = IMAGE_STYLE_TEMPLATES[style] ?? IMAGE_STYLE_TEMPLATES.minimal;
	return `${template(theme)} Leave generous empty space for text overlay. Absolutely no text, letters or logos in the image.`;
}

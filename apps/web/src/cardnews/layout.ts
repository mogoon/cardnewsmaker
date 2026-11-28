import { loadFonts } from "@/fonts/google-fonts";
import { setCanvasLetterSpacing } from "@/text/layout";
import { FONT_SIZE_SCALE_REFERENCE } from "@/text/typography";
import type { CreateTextElement } from "@/timeline";
import { DEFAULTS } from "@/timeline/defaults";
import type { MediaTime } from "@/wasm";
import type { CardTrackRole } from "./placement";
import { CARD_CANVAS_SIZES, type CardDeckStyle, type CardSlide } from "./types";

/*
 * Turns a slide into OpenCut text elements. Both the timeline placement and
 * the card screen preview use this, so what the card screen shows is exactly
 * what ends up in the video editor.
 */

const PADDING_RATIO = 0.09;
const TITLE_SIZE_RATIO = 0.064;
const COVER_TITLE_SIZE_RATIO = 0.08;
const BODY_SIZE_RATIO = 0.04;
const META_SIZE_RATIO = 0.026;
const TITLE_LINE_HEIGHT = 1.25;
const BODY_LINE_HEIGHT = 1.6;
const TITLE_BODY_GAP_RATIO = 0.045;

type Measure = (args: { text: string; px: number; weight: string }) => number;

export interface DeckLayout {
	width: number;
	height: number;
	style: CardDeckStyle;
	measure: Measure;
}

function createMeasure({ fontFamily }: { fontFamily: string }): Measure {
	const ctx = document.createElement("canvas").getContext("2d");
	return ({ text, px, weight }) => {
		if (!ctx) return text.length * px * 0.9;
		ctx.font = `${weight} ${px}px "${fontFamily}", sans-serif`;
		setCanvasLetterSpacing({ ctx, letterSpacingPx: 0 });
		return ctx.measureText(text).width;
	};
}

/** Loads the deck font (text wrapping measures with it) and returns the layout context. */
export async function prepareDeckLayout({
	style,
}: {
	style: CardDeckStyle;
}): Promise<DeckLayout> {
	await loadFonts({ families: [style.fontFamily] });
	const { width, height } = CARD_CANVAS_SIZES[style.ratio];
	return { width, height, style, measure: createMeasure({ fontFamily: style.fontFamily }) };
}

/** Wraps by measured width. Korean has few spaces, so break per character when a word overflows. */
function wrapText({
	text,
	maxWidth,
	px,
	weight,
	measure,
}: {
	text: string;
	maxWidth: number;
	px: number;
	weight: string;
	measure: Measure;
}): string {
	const fits = (line: string) => measure({ text: line, px, weight }) <= maxWidth;
	const output: string[] = [];

	for (const paragraph of text.replace(/\r\n/g, "\n").split("\n")) {
		let line = "";
		for (const token of paragraph.trim().split(/(\s+)/)) {
			const candidate = line + token;
			if (fits(candidate)) {
				line = candidate;
				continue;
			}
			if (line.trim()) {
				output.push(line.trimEnd());
				line = token.trimStart();
			} else {
				line = candidate;
			}
			if (fits(line)) continue;
			// a single token wider than the line: split it by character
			let chunk = "";
			for (const char of line) {
				if (!chunk || fits(chunk + char)) {
					chunk += char;
				} else {
					output.push(chunk);
					chunk = char;
				}
			}
			line = chunk;
		}
		output.push(line.trimEnd());
	}
	return output.join("\n");
}

function buildText({
	name,
	content,
	px,
	weight,
	lineHeight,
	color,
	align,
	x,
	y,
	fontFamily,
	canvasHeight,
	startTime,
	duration,
}: {
	name: string;
	content: string;
	px: number;
	weight: "normal" | "bold";
	lineHeight: number;
	color: string;
	align: "left" | "center" | "right";
	x: number;
	y: number;
	fontFamily: string;
	canvasHeight: number;
	startTime: MediaTime;
	duration: MediaTime;
}): CreateTextElement {
	return {
		...DEFAULTS.text.element,
		name,
		startTime,
		duration,
		params: {
			...DEFAULTS.text.element.params,
			content,
			fontFamily,
			fontSize: px / (canvasHeight / FONT_SIZE_SCALE_REFERENCE),
			fontWeight: weight,
			color,
			textAlign: align,
			lineHeight,
			"transform.positionX": x,
			"transform.positionY": y,
		},
	};
}

export function buildSlideTexts({
	layout,
	slide,
	index,
	total,
	startTime,
	duration,
}: {
	layout: DeckLayout;
	slide: CardSlide;
	index: number;
	total: number;
	startTime: MediaTime;
	duration: MediaTime;
}): Partial<Record<CardTrackRole, CreateTextElement>> {
	const { width, height, style, measure } = layout;
	const padding = width * PADDING_RATIO;
	const contentWidth = width - padding * 2;
	const textX = style.align === "center" ? 0 : -width / 2 + padding;
	const common = {
		fontFamily: style.fontFamily,
		canvasHeight: height,
		color: slide.textColor,
		startTime,
		duration,
	};
	const texts: Partial<Record<CardTrackRole, CreateTextElement>> = {};

	// title + body, stacked and centred vertically as one block
	const titlePx = width * (index === 0 ? COVER_TITLE_SIZE_RATIO : TITLE_SIZE_RATIO);
	const bodyPx = width * BODY_SIZE_RATIO;
	const title = wrapText({ text: slide.title, maxWidth: contentWidth, px: titlePx, weight: "bold", measure });
	const body = wrapText({ text: slide.body, maxWidth: contentWidth, px: bodyPx, weight: "normal", measure });
	const titleHeight = slide.title.trim()
		? title.split("\n").length * titlePx * TITLE_LINE_HEIGHT
		: 0;
	const bodyHeight = slide.body.trim()
		? body.split("\n").length * bodyPx * BODY_LINE_HEIGHT
		: 0;
	const gap = titleHeight && bodyHeight ? width * TITLE_BODY_GAP_RATIO : 0;
	const top = -(titleHeight + gap + bodyHeight) / 2;

	if (titleHeight) {
		texts.title = buildText({
			...common,
			name: `카드 ${index + 1} 제목`,
			content: title,
			px: titlePx,
			weight: "bold",
			lineHeight: TITLE_LINE_HEIGHT,
			align: style.align,
			x: textX,
			y: top + titleHeight / 2,
		});
	}
	if (bodyHeight) {
		texts.body = buildText({
			...common,
			name: `카드 ${index + 1} 본문`,
			content: body,
			px: bodyPx,
			weight: "normal",
			lineHeight: BODY_LINE_HEIGHT,
			align: style.align,
			x: textX,
			y: top + titleHeight + gap + bodyHeight / 2,
		});
	}

	// badge (top-left) and page number (bottom-right)
	const metaPx = width * META_SIZE_RATIO;
	if (style.badge.trim()) {
		texts.badge = buildText({
			...common,
			name: `카드 ${index + 1} 뱃지`,
			content: style.badge.trim(),
			px: metaPx,
			weight: "bold",
			lineHeight: 1.2,
			align: "left",
			x: -width / 2 + padding,
			y: -height / 2 + padding,
		});
	}
	if (style.showPageNumber) {
		texts.page = buildText({
			...common,
			name: `카드 ${index + 1} 페이지`,
			content: `${index + 1} / ${total}`,
			px: metaPx,
			weight: "bold",
			lineHeight: 1.2,
			align: "right",
			x: width / 2 - padding,
			y: height / 2 - padding,
		});
	}
	return texts;
}

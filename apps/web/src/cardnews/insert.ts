import type { EditorCore } from "@/core";
import {
	AddTrackCommand,
	BatchCommand,
	DeleteElementsCommand,
	InsertElementCommand,
	type Command,
} from "@/commands";
import { AddMediaAssetCommand, RemoveMediaAssetCommand } from "@/commands/media";
import { UpdateProjectSettingsCommand } from "@/commands/project";
import { loadFonts } from "@/fonts/google-fonts";
import { processMediaAssets } from "@/media/processing";
import { DEFAULTS } from "@/timeline/defaults";
import { buildElementFromMedia } from "@/timeline/element-utils";
import type { CreateTextElement } from "@/timeline";
import { FONT_SIZE_SCALE_REFERENCE } from "@/text/typography";
import { setCanvasLetterSpacing } from "@/text/layout";
import {
	addMediaTime,
	mediaTimeFromSeconds,
	type MediaTime,
} from "@/wasm";
import { renderSlideBackground } from "./background";
import { findPlacedCards, type CardPlacement, type CardTrackRole } from "./placement";
import { CARD_CANVAS_SIZES, type CardDeckStyle, type CardSlide } from "./types";

const PADDING_RATIO = 0.09;
const TITLE_SIZE_RATIO = 0.064;
const COVER_TITLE_SIZE_RATIO = 0.08;
const BODY_SIZE_RATIO = 0.04;
const META_SIZE_RATIO = 0.026;
const TITLE_LINE_HEIGHT = 1.25;
const BODY_LINE_HEIGHT = 1.6;
const TITLE_BODY_GAP_RATIO = 0.045;

type Measure = (args: { text: string; px: number; weight: string }) => number;

function createMeasure({ fontFamily }: { fontFamily: string }): Measure {
	const ctx = document.createElement("canvas").getContext("2d");
	return ({ text, px, weight }) => {
		if (!ctx) return text.length * px * 0.9;
		ctx.font = `${weight} ${px}px "${fontFamily}", sans-serif`;
		setCanvasLetterSpacing({ ctx, letterSpacingPx: 0 });
		return ctx.measureText(text).width;
	};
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

function pxToFontSize({ px, canvasHeight }: { px: number; canvasHeight: number }) {
	return px / (canvasHeight / FONT_SIZE_SCALE_REFERENCE);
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
			fontSize: pxToFontSize({ px, canvasHeight }),
			fontWeight: weight,
			color,
			textAlign: align,
			lineHeight,
			"transform.positionX": x,
			"transform.positionY": y,
		},
	};
}

export async function insertCardDeck({
	editor,
	slides,
	style,
	previous,
	mode,
	onProgress,
}: {
	editor: EditorCore;
	slides: CardSlide[];
	style: CardDeckStyle;
	/** the project's last placement, if any */
	previous: CardPlacement | undefined;
	/** replace the previously placed cards, or add a new deck at the end */
	mode: "replace" | "append";
	onProgress?: (message: string) => void;
}): Promise<CardPlacement> {
	const project = editor.project.getActive();
	if (!project) throw new Error("열린 프로젝트가 없습니다.");
	if (slides.length === 0) throw new Error("슬라이드가 없습니다.");

	const scene = editor.scenes.getActiveScene();
	const placed =
		mode === "replace" ? findPlacedCards({ editor, placement: previous }) : null;
	const replacing = placed !== null && placed.elements.length > 0;

	const { width, height } = CARD_CANVAS_SIZES[style.ratio];
	const padding = width * PADDING_RATIO;
	const contentWidth = width - padding * 2;
	const slideDuration = mediaTimeFromSeconds({ seconds: style.secondsPerSlide });
	const baseTime = replacing
		? placed.elements.reduce(
				(min, element) => (element.startTime < min ? element.startTime : min),
				placed.elements[0].startTime,
			)
		: editor.timeline.getTotalDuration();

	onProgress?.("폰트 불러오는 중...");
	await loadFonts({ families: [style.fontFamily] });
	const measure = createMeasure({ fontFamily: style.fontFamily });

	const commands: Command[] = [];
	const sizeChanged =
		project.settings.canvasSize.width !== width ||
		project.settings.canvasSize.height !== height;
	if (sizeChanged) {
		commands.push(
			new UpdateProjectSettingsCommand({
				canvasSize: { width, height },
				canvasSizeMode: "custom",
			}),
		);
	}

	if (replacing) {
		commands.push(
			new DeleteElementsCommand({
				elements: placed.elements.map(({ trackId, elementId }) => ({
					trackId,
					elementId,
				})),
			}),
			...placed.removableMediaIds.map(
				(assetId) =>
					new RemoveMediaAssetCommand({ projectId: project.metadata.id, assetId }),
			),
		);
	}

	// reuse the deck's text tracks when they still exist, so an update stays in place
	const resolveTrack = (role: CardTrackRole): string => {
		const existing = replacing ? placed.trackIds[role] : null;
		if (existing) return existing;
		const addTrack = new AddTrackCommand({ type: "text", index: 0 });
		commands.push(addTrack);
		return addTrack.getTrackId();
	};
	// each AddTrack goes to the top, so the last resolved ends up uppermost
	const bodyTrackId = resolveTrack("body");
	const titleTrackId = resolveTrack("title");
	const badgeTrackId = style.badge.trim() ? resolveTrack("badge") : null;
	const pageTrackId = style.showPageNumber ? resolveTrack("page") : null;

	const newElementIds: string[] = [];
	const newMediaIds: string[] = [];
	const insert = (command: InsertElementCommand) => {
		newElementIds.push(command.getElementId());
		commands.push(command);
	};

	const mainTrackId = scene.tracks.main.id;
	const textX = style.align === "center" ? 0 : -width / 2 + padding;

	for (const [index, slide] of slides.entries()) {
		onProgress?.(`카드 ${index + 1}/${slides.length} 배치 중...`);
		const startTime = addMediaTime({
			a: baseTime,
			b: mediaTimeFromSeconds({ seconds: style.secondsPerSlide * index }),
		});

		// background
		const file = await renderSlideBackground({
			slide,
			width,
			height,
			overlay: style.overlay,
			fileName: `card-${String(index + 1).padStart(2, "0")}.png`,
		});
		const [asset] = await processMediaAssets({ files: [file] });
		if (!asset) throw new Error("배경 이미지를 저장하지 못했습니다.");
		const addMedia = new AddMediaAssetCommand({
			projectId: project.metadata.id,
			asset,
		});
		commands.push(addMedia);
		newMediaIds.push(addMedia.getAssetId());
		insert(
			new InsertElementCommand({
				placement: { mode: "explicit", trackId: mainTrackId },
				element: buildElementFromMedia({
					mediaId: addMedia.getAssetId(),
					mediaType: "image",
					name: `카드 ${index + 1} 배경`,
					duration: slideDuration,
					startTime,
				}),
			}),
		);

		// title + body, stacked and centred vertically as one block
		const isCover = index === 0;
		const titlePx = width * (isCover ? COVER_TITLE_SIZE_RATIO : TITLE_SIZE_RATIO);
		const bodyPx = width * BODY_SIZE_RATIO;
		const title = wrapText({
			text: slide.title,
			maxWidth: contentWidth,
			px: titlePx,
			weight: "bold",
			measure,
		});
		const body = wrapText({
			text: slide.body,
			maxWidth: contentWidth,
			px: bodyPx,
			weight: "normal",
			measure,
		});
		const titleHeight = slide.title ? title.split("\n").length * titlePx * TITLE_LINE_HEIGHT : 0;
		const bodyHeight = slide.body ? body.split("\n").length * bodyPx * BODY_LINE_HEIGHT : 0;
		const gap = titleHeight && bodyHeight ? width * TITLE_BODY_GAP_RATIO : 0;
		const top = -(titleHeight + gap + bodyHeight) / 2;

		if (slide.title) {
			insert(
				new InsertElementCommand({
					placement: { mode: "explicit", trackId: titleTrackId },
					element: buildText({
						name: `카드 ${index + 1} 제목`,
						content: title,
						px: titlePx,
						weight: "bold",
						lineHeight: TITLE_LINE_HEIGHT,
						color: slide.textColor,
						align: style.align,
						x: textX,
						y: top + titleHeight / 2,
						fontFamily: style.fontFamily,
						canvasHeight: height,
						startTime,
						duration: slideDuration,
					}),
				}),
			);
		}
		if (slide.body) {
			insert(
				new InsertElementCommand({
					placement: { mode: "explicit", trackId: bodyTrackId },
					element: buildText({
						name: `카드 ${index + 1} 본문`,
						content: body,
						px: bodyPx,
						weight: "normal",
						lineHeight: BODY_LINE_HEIGHT,
						color: slide.textColor,
						align: style.align,
						x: textX,
						y: top + titleHeight + gap + bodyHeight / 2,
						fontFamily: style.fontFamily,
						canvasHeight: height,
						startTime,
						duration: slideDuration,
					}),
				}),
			);
		}

		// badge (top-left) and page number (bottom-right)
		const metaPx = width * META_SIZE_RATIO;
		const metaParts: Array<{
			text: string;
			align: "left" | "right";
			x: number;
			y: number;
			trackId: string;
		}> = [];
		if (badgeTrackId) {
			metaParts.push({
				trackId: badgeTrackId,
				text: style.badge.trim(),
				align: "left",
				x: -width / 2 + padding,
				y: -height / 2 + padding,
			});
		}
		if (pageTrackId) {
			metaParts.push({
				trackId: pageTrackId,
				text: `${index + 1} / ${slides.length}`,
				align: "right",
				x: width / 2 - padding,
				y: height / 2 - padding,
			});
		}
		for (const meta of metaParts) {
			insert(
				new InsertElementCommand({
					placement: { mode: "explicit", trackId: meta.trackId },
					element: buildText({
						name: `카드 ${index + 1} ${meta.align === "left" ? "뱃지" : "페이지"}`,
						content: meta.text,
						px: metaPx,
						weight: "bold",
						lineHeight: 1.2,
						color: slide.textColor,
						align: meta.align,
						x: meta.x,
						y: meta.y,
						fontFamily: style.fontFamily,
						canvasHeight: height,
						startTime,
						duration: slideDuration,
					}),
				}),
			);
		}
	}

	editor.command.execute({ command: new BatchCommand(commands) });

	// Remember this deck. When replacing, also keep the ids just deleted:
	// undoing this update restores them and they must still be recognised.
	const carried = replacing && previous ? previous : undefined;
	return {
		sceneId: scene.id,
		elementIds: [...newElementIds, ...(replacing ? placed.elements.map((e) => e.elementId) : [])],
		mediaIds: [...newMediaIds, ...(replacing ? placed.removableMediaIds : [])],
		trackIds: {
			title: unique([titleTrackId, ...(carried?.trackIds.title ?? [])]),
			body: unique([bodyTrackId, ...(carried?.trackIds.body ?? [])]),
			badge: unique([badgeTrackId, ...(carried?.trackIds.badge ?? [])]),
			page: unique([pageTrackId, ...(carried?.trackIds.page ?? [])]),
		},
	};
}

function unique(values: Array<string | null>): string[] {
	return [...new Set(values.filter((value): value is string => value !== null))];
}

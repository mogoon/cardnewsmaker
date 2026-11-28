import { DEFAULT_FPS } from "@/fps/defaults";
import type { MediaAsset } from "@/media/types";
import { CanvasRenderer } from "@/services/renderer/canvas-renderer";
import { buildScene } from "@/services/renderer/scene-builder";
import type { SceneTracks, TextTrack, TimelineElement } from "@/timeline";
import { buildElementFromMedia } from "@/timeline/element-utils";
import { buildEmptyTrack } from "@/timeline/placement";
import { generateUUID } from "@/utils/id";
import { mediaTimeFromSeconds, roundMediaTime, ZERO_MEDIA_TIME } from "@/wasm";
import { renderSlideBackground } from "./background";
import { buildSlideTexts, type DeckLayout } from "./layout";
import type { CardSlide } from "./types";

/*
 * Renders one card through OpenCut's own renderer from an in-memory scene
 * (nothing touches the project timeline), so the card screen preview and the
 * PNG export look exactly like the cards placed in the video editor.
 */

const PREVIEW_SECONDS = 1;
const BACKGROUND_CACHE_LIMIT = 40;
const backgroundUrls = new Map<string, string>();

function fingerprint(value: string | undefined): string {
	if (!value) return "-";
	// data URLs are large; length plus both ends is enough to tell images apart
	return `${value.length}:${value.slice(0, 64)}:${value.slice(-64)}`;
}

async function backgroundUrl({
	slide,
	layout,
}: {
	slide: CardSlide;
	layout: DeckLayout;
}): Promise<string> {
	const key = [
		layout.width,
		layout.height,
		layout.style.overlay,
		slide.bgColor,
		fingerprint(slide.bgImage),
	].join("|");
	const cached = backgroundUrls.get(key);
	if (cached) return cached;

	const file = await renderSlideBackground({
		slide,
		width: layout.width,
		height: layout.height,
		overlay: layout.style.overlay,
		fileName: "card-bg.png",
	});
	const url = URL.createObjectURL(file);
	backgroundUrls.set(key, url);
	if (backgroundUrls.size > BACKGROUND_CACHE_LIMIT) {
		const [oldestKey, oldestUrl] = backgroundUrls.entries().next().value as [string, string];
		backgroundUrls.delete(oldestKey);
		URL.revokeObjectURL(oldestUrl);
	}
	return url;
}

function textTrack({ element }: { element: TimelineElement | undefined }): TextTrack {
	const track = buildEmptyTrack({ id: generateUUID(), type: "text" });
	return element ? { ...track, elements: [element as TextTrack["elements"][number]] } : track;
}

let renderer: CanvasRenderer | null = null;
let queue: Promise<unknown> = Promise.resolve();

/** Serialises renders: OpenCut's compositor is a single shared instance. */
function enqueue<T>(task: () => Promise<T>): Promise<T> {
	const next = queue.then(task, task);
	queue = next.catch(() => undefined);
	return next;
}

export function renderCardToCanvas({
	layout,
	slide,
	index,
	total,
	target,
}: {
	layout: DeckLayout;
	slide: CardSlide;
	index: number;
	total: number;
	target: HTMLCanvasElement;
}): Promise<void> {
	return enqueue(async () => {
		const { width, height } = layout;
		const duration = mediaTimeFromSeconds({ seconds: PREVIEW_SECONDS });
		const url = await backgroundUrl({ slide, layout });

		const asset: MediaAsset = {
			id: "card-background",
			name: "card-bg.png",
			type: "image",
			file: new File([], "card-bg.png", { type: "image/png" }),
			url,
			width,
			height,
		};
		const background = {
			...buildElementFromMedia({
				mediaId: asset.id,
				mediaType: "image",
				name: "배경",
				duration,
				startTime: ZERO_MEDIA_TIME,
			}),
			id: generateUUID(),
		} as TimelineElement;

		const texts = buildSlideTexts({
			layout,
			slide,
			index,
			total,
			startTime: ZERO_MEDIA_TIME,
			duration,
		});
		const withId = (element: (typeof texts)[keyof typeof texts]) =>
			element ? ({ ...element, id: generateUUID() } as TimelineElement) : undefined;

		const main = buildEmptyTrack({ id: generateUUID(), type: "video" });
		const tracks: SceneTracks = {
			// top to bottom, the same order the timeline placement uses
			overlay: [
				textTrack({ element: withId(texts.page) }),
				textTrack({ element: withId(texts.badge) }),
				textTrack({ element: withId(texts.title) }),
				textTrack({ element: withId(texts.body) }),
			],
			main: { ...main, elements: [background as typeof main.elements[number]] },
			audio: [],
		};

		const scene = buildScene({
			tracks,
			mediaAssets: [asset],
			duration,
			canvasSize: { width, height },
			background: { type: "color", color: "#000000" },
		});

		if (!renderer || renderer.width !== width || renderer.height !== height) {
			renderer = new CanvasRenderer({ width, height, fps: DEFAULT_FPS });
		}
		if (target.width !== width || target.height !== height) {
			target.width = width;
			target.height = height;
		}
		await renderer.renderToCanvas({
			node: scene,
			time: roundMediaTime({ time: duration / 2 }),
			targetCanvas: target,
		});
	});
}


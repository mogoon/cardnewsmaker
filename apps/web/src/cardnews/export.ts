import JSZip from "jszip";
import type { EditorCore } from "@/core";
import { buildScene } from "@/services/renderer/scene-builder";
import { CanvasRenderer } from "@/services/renderer/canvas-renderer";
import { roundMediaTime } from "@/wasm";
import { prepareDeckLayout } from "./layout";
import { renderCardToCanvas } from "./preview";
import type { CardDeckStyle, CardSlide } from "./types";

export function downloadBlob({ blob, fileName }: { blob: Blob; fileName: string }) {
	const url = URL.createObjectURL(blob);
	const link = document.createElement("a");
	link.href = url;
	link.download = fileName;
	link.click();
	// give the browser time to start the download before releasing the URL
	setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * Renders one PNG per card. A card is one element on the main track,
 * captured at its midpoint so every overlay (title, body, badge) is visible.
 */
export async function exportCardsAsPngZip({
	editor,
	onProgress,
}: {
	editor: EditorCore;
	onProgress?: (message: string) => void;
}): Promise<number> {
	const project = editor.project.getActive();
	if (!project) throw new Error("열린 프로젝트가 없습니다.");

	const tracks = editor.scenes.getActiveScene().tracks;
	const cards = [...tracks.main.elements].sort(
		(a, b) => a.startTime - b.startTime,
	);
	if (cards.length === 0) {
		throw new Error("메인 트랙에 카드가 없습니다.");
	}

	const { canvasSize, background, fps } = project.settings;
	const duration = editor.timeline.getTotalDuration();
	const scene = buildScene({
		tracks,
		mediaAssets: editor.media.getAssets(),
		duration,
		canvasSize,
		background,
	});
	const renderer = new CanvasRenderer({
		width: canvasSize.width,
		height: canvasSize.height,
		fps,
	});
	const target = document.createElement("canvas");
	target.width = canvasSize.width;
	target.height = canvasSize.height;

	const zip = new JSZip();
	for (const [index, card] of cards.entries()) {
		onProgress?.(`카드 ${index + 1}/${cards.length} 렌더링 중...`);
		const time = roundMediaTime({ time: card.startTime + card.duration / 2 });
		await renderer.renderToCanvas({ node: scene, time, targetCanvas: target });
		const blob = await new Promise<Blob | null>((resolve) =>
			target.toBlob(resolve, "image/png"),
		);
		if (!blob) throw new Error(`카드 ${index + 1} 이미지를 만들지 못했습니다.`);
		zip.file(`card_${String(index + 1).padStart(2, "0")}.png`, blob);
	}

	onProgress?.("ZIP 압축 중...");
	const zipBlob = await zip.generateAsync({ type: "blob" });
	const safeName = safeFileName({ name: project.metadata.name });
	downloadBlob({ blob: zipBlob, fileName: `${safeName}_cards.zip` });
	return cards.length;
}

function safeFileName({ name }: { name: string }) {
	return name.replace(/[\\/:*?"<>|]/g, "_").trim() || "cardnews";
}

function canvasToPng({ canvas }: { canvas: HTMLCanvasElement }): Promise<Blob> {
	return new Promise((resolve, reject) =>
		canvas.toBlob(
			(blob) => (blob ? resolve(blob) : reject(new Error("이미지를 만들지 못했습니다."))),
			"image/png",
		),
	);
}

/** One card straight from the deck, no timeline needed (card screen). */
export async function downloadDeckCard({
	slides,
	style,
	index,
	projectName,
}: {
	slides: CardSlide[];
	style: CardDeckStyle;
	index: number;
	projectName: string;
}): Promise<void> {
	const layout = await prepareDeckLayout({ style });
	const canvas = document.createElement("canvas");
	await renderCardToCanvas({ layout, slide: slides[index], index, total: slides.length, target: canvas });
	downloadBlob({
		blob: await canvasToPng({ canvas }),
		fileName: `${safeFileName({ name: projectName })}_${String(index + 1).padStart(2, "0")}.png`,
	});
}

/** Every card of the deck as PNGs in one ZIP (card screen). */
export async function downloadDeckZip({
	slides,
	style,
	projectName,
	onProgress,
}: {
	slides: CardSlide[];
	style: CardDeckStyle;
	projectName: string;
	onProgress?: (message: string) => void;
}): Promise<void> {
	if (slides.length === 0) throw new Error("슬라이드가 없습니다.");
	const layout = await prepareDeckLayout({ style });
	const canvas = document.createElement("canvas");
	const zip = new JSZip();
	for (const [index, slide] of slides.entries()) {
		onProgress?.(`카드 ${index + 1}/${slides.length} 렌더링 중...`);
		await renderCardToCanvas({ layout, slide, index, total: slides.length, target: canvas });
		zip.file(`card_${String(index + 1).padStart(2, "0")}.png`, await canvasToPng({ canvas }));
	}
	onProgress?.("ZIP 압축 중...");
	downloadBlob({
		blob: await zip.generateAsync({ type: "blob" }),
		fileName: `${safeFileName({ name: projectName })}_cards.zip`,
	});
}

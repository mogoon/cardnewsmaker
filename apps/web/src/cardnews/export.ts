import JSZip from "jszip";
import type { EditorCore } from "@/core";
import { buildScene } from "@/services/renderer/scene-builder";
import { CanvasRenderer } from "@/services/renderer/canvas-renderer";
import { roundMediaTime } from "@/wasm";

function downloadBlob({ blob, fileName }: { blob: Blob; fileName: string }) {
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
	const safeName = project.metadata.name.replace(/[\\/:*?"<>|]/g, "_") || "cardnews";
	downloadBlob({ blob: zipBlob, fileName: `${safeName}_cards.zip` });
	return cards.length;
}

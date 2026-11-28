import type { CardSlide } from "./types";

function loadImage({ src }: { src: string }): Promise<HTMLImageElement> {
	return new Promise((resolve, reject) => {
		const image = new Image();
		image.onload = () => resolve(image);
		image.onerror = () => reject(new Error("배경 이미지를 불러오지 못했습니다."));
		image.src = src;
	});
}

/**
 * Renders a slide background at the exact canvas size so OpenCut's
 * contain-fit places it edge to edge: solid colour, or the image
 * cover-cropped with the darkening overlay baked in.
 */
export async function renderSlideBackground({
	slide,
	width,
	height,
	overlay,
	fileName,
}: {
	slide: CardSlide;
	width: number;
	height: number;
	overlay: number;
	fileName: string;
}): Promise<File> {
	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = height;
	const ctx = canvas.getContext("2d");
	if (!ctx) throw new Error("캔버스를 만들 수 없습니다.");

	ctx.fillStyle = slide.bgColor;
	ctx.fillRect(0, 0, width, height);

	if (slide.bgImage) {
		const image = await loadImage({ src: slide.bgImage });
		const scale = Math.max(
			width / image.naturalWidth,
			height / image.naturalHeight,
		);
		const drawWidth = image.naturalWidth * scale;
		const drawHeight = image.naturalHeight * scale;
		ctx.drawImage(
			image,
			(width - drawWidth) / 2,
			(height - drawHeight) / 2,
			drawWidth,
			drawHeight,
		);
		if (overlay > 0) {
			ctx.fillStyle = `rgba(0,0,0,${Math.min(overlay, 100) / 100})`;
			ctx.fillRect(0, 0, width, height);
		}
	}

	const blob = await new Promise<Blob | null>((resolve) =>
		canvas.toBlob(resolve, "image/png"),
	);
	if (!blob) throw new Error("배경 이미지를 만들지 못했습니다.");
	return new File([blob], fileName, { type: "image/png" });
}

export async function readFileAsDataUrl({
	file,
}: {
	file: File;
}): Promise<string> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => resolve(String(reader.result));
		reader.onerror = () => reject(reader.error);
		reader.readAsDataURL(file);
	});
}

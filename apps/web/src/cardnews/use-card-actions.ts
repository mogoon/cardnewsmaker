"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { CardNewsApiError, generateDeck, generateImage } from "./api";
import { buildImagePrompt } from "./prompts";
import { createSlide, openDeck, useCardNewsStore } from "./store";
import { GEMINI_ASPECT, type CardSlide } from "./types";

export type Busy = { action: string; step: string } | null;

export function errorMessage(error: unknown) {
	return error instanceof Error ? error.message : "알 수 없는 오류";
}

/** Opens the project's deck in the shared store once the project id is known. */
export function useCardDeck({ projectId }: { projectId: string | null }) {
	const deckStatus = useCardNewsStore((s) =>
		s.projectId === projectId ? s.deckStatus : "idle",
	);
	useEffect(() => {
		if (projectId) void openDeck({ projectId });
	}, [projectId]);
	return deckStatus === "ready";
}

/** AI generation plus a busy/progress state shared by both card news screens. */
export function useCardActions() {
	const [busy, setBusy] = useState<Busy>(null);

	const run = useCallback(
		async (action: string, task: (step: (s: string) => void) => Promise<void>) => {
			setBusy({ action, step: "" });
			try {
				await task((step) => setBusy({ action, step }));
			} catch (error) {
				toast.error(errorMessage(error));
			} finally {
				setBusy(null);
			}
		},
		[],
	);

	const generateBackgrounds = useCallback(
		async ({ targets, step }: { targets: CardSlide[]; step: (s: string) => void }) => {
			const { form, style } = useCardNewsStore.getState();
			let done = 0;
			for (const [i, slide] of targets.entries()) {
				step(`배경 이미지 ${i + 1}/${targets.length}...`);
				const theme = slide.imagePrompt || `${slide.title}. ${slide.body}`;
				try {
					const dataUrl = await generateImage({
						prompt: buildImagePrompt({ style: form.imageStyle, theme }),
						aspectRatio: GEMINI_ASPECT[style.ratio],
					});
					useCardNewsStore
						.getState()
						.updateSlide(slide.id, { bgImage: dataUrl, textColor: "#FFFFFF" });
					done++;
				} catch (error) {
					toast.error(`카드 이미지: ${errorMessage(error)}`);
					if (error instanceof CardNewsApiError && error.isQuota) break;
				}
			}
			if (done) toast.success(`배경 이미지 ${done}장 생성 완료`);
		},
		[],
	);

	const generate = useCallback(
		() =>
			run("generate", async (step) => {
				const store = useCardNewsStore.getState();
				const { form } = store;
				if (!form.topic.trim()) throw new Error("주제를 입력하세요.");
				if (
					store.slides.length > 0 &&
					!window.confirm("지금 슬라이드를 새로 생성한 내용으로 바꿀까요?")
				) {
					return;
				}
				step("글 생성 중...");
				const deck = await generateDeck({
					topic: form.topic,
					count: form.count,
					tone: form.tone,
					withImagePrompts: form.withImages,
				});
				const slides = deck.slides.map((s, index) =>
					createSlide({ index, ...s, dark: form.withImages }),
				);
				store.setSlides(slides);
				store.setMeta({ hashtags: deck.hashtags, caption: deck.caption });
				toast.success(`${slides.length}장 생성 완료`);
				if (form.withImages) await generateBackgrounds({ targets: slides, step });
			}),
		[run, generateBackgrounds],
	);

	const regenerateBackground = useCallback(
		(slide: CardSlide) =>
			run("image", (step) => generateBackgrounds({ targets: [slide], step })),
		[run, generateBackgrounds],
	);

	return { busy, isBusy: busy !== null, run, generate, regenerateBackground };
}

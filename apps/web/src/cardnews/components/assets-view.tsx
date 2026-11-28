"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef } from "react";
import { toast } from "sonner";
import { PanelView } from "@/components/editor/panels/assets/views/base-panel";
import {
	Section,
	SectionContent,
	SectionHeader,
	SectionTitle,
} from "@/components/section";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useEditor } from "@/editor/use-editor";
import { exportCardsAsPngZip } from "@/cardnews/export";
import { insertCardDeck } from "@/cardnews/insert";
import { findPlacedCards } from "@/cardnews/placement";
import { useCardNewsStore } from "@/cardnews/store";
import { useCardActions, useCardDeck } from "@/cardnews/use-card-actions";
import {
	ApiKeySection,
	GenerateSection,
	MetaSection,
	SlideEditor,
	StyleSection,
} from "./sections";

/** "카드뉴스" tab of the video editor. */
export function CardNewsView() {
	const editor = useEditor();
	const router = useRouter();
	const projectId = useEditor((e) => e.project.getActive()?.metadata.id ?? null);
	const deckReady = useCardDeck({ projectId });
	const slides = useCardNewsStore((s) => s.slides);
	const placement = useCardNewsStore((s) =>
		s.projectId === projectId ? s.placement : undefined,
	);
	const placedCount = useEditor(
		(e) => findPlacedCards({ editor: e, placement })?.elements.length ?? 0,
	);
	const { busy, isBusy, run, generate, regenerateBackground } = useCardActions();

	const place = useCallback(
		(mode: "replace" | "append") =>
			run(mode, async (step) => {
				const state = useCardNewsStore.getState();
				if (!projectId || state.projectId !== projectId || state.deckStatus !== "ready") {
					throw new Error("카드를 불러오는 중입니다. 잠시 후 다시 시도하세요.");
				}
				const updating =
					mode === "replace" &&
					(findPlacedCards({ editor, placement: state.placement })?.elements.length ?? 0) > 0;
				const next = await insertCardDeck({
					editor,
					slides: state.slides,
					style: state.style,
					previous: state.placement,
					mode,
					onProgress: step,
				});
				state.setPlacement(next);
				toast.success(
					updating ? "타임라인의 카드를 업데이트했습니다" : "타임라인에 카드를 배치했습니다",
				);
			}),
		[editor, projectId, run],
	);

	// coming from the card screen's "영상으로 편집": apply the deck once
	const applied = useRef(false);
	useEffect(() => {
		if (applied.current || !deckReady) return;
		if (new URLSearchParams(window.location.search).get("cards") !== "apply") return;
		applied.current = true;
		router.replace(`/editor/${projectId}`);
		if (useCardNewsStore.getState().slides.length > 0) void place("replace");
	}, [deckReady, projectId, router, place]);

	const handleExportPng = () =>
		run("png", async (step) => {
			const count = await exportCardsAsPngZip({ editor, onProgress: step });
			toast.success(`PNG ${count}장 저장 완료`);
		});

	return (
		<PanelView
			title="카드뉴스"
			contentClassName="px-0 pb-6"
			actions={
				projectId && (
					<Button
						variant="outline"
						size="sm"
						disabled={isBusy}
						onClick={async () => {
							// write the timeline before leaving; the card screen reloads the project
							await editor.save.flush().catch(() => undefined);
							router.push(`/cards/${projectId}`);
						}}
					>
						카드 화면
					</Button>
				)
			}
		>
			{!deckReady ? (
				<div className="flex justify-center p-6">
					<Spinner />
				</div>
			) : (
				<>
					<ApiKeySection />
					<GenerateSection busy={busy} onGenerate={generate} />
					<StyleSection />
					<Section sectionKey="cardnews-slides">
						<SectionHeader>
							<SectionTitle>
								슬라이드 {slides.length ? `(${slides.length})` : ""}
							</SectionTitle>
						</SectionHeader>
						<SectionContent>
							<div className="flex flex-col gap-3">
								{slides.map((slide, index) => (
									<SlideEditor
										key={slide.id}
										slide={slide}
										index={index}
										total={slides.length}
										disabled={isBusy}
										onRegenerateImage={() => regenerateBackground(slide)}
									/>
								))}
								<Button
									variant="outline"
									onClick={useCardNewsStore.getState().addSlide}
									disabled={isBusy}
								>
									+ 슬라이드 추가
								</Button>
								<Button
									onClick={() => place("replace")}
									disabled={isBusy || slides.length === 0}
								>
									{busy?.action === "replace" && <Spinner className="mr-1" />}
									{busy?.action === "replace"
										? busy.step
										: placedCount > 0
											? "타임라인 업데이트"
											: "타임라인에 배치"}
								</Button>
								{placedCount > 0 && (
									<>
										<p className="text-muted-foreground text-xs">
											업데이트하면 이전에 배치한 카드 요소만 새로 바뀝니다. 직접 넣은
											음악·자막·영상은 그대로 두지만, 카드 요소를 손으로 고친 내용은
											사라집니다. (Ctrl+Z로 되돌릴 수 있어요)
										</p>
										<Button
											variant="outline"
											size="sm"
											onClick={() => place("append")}
											disabled={isBusy || slides.length === 0}
										>
											{busy?.action === "append" ? busy.step : "뒤에 새로 추가"}
										</Button>
									</>
								)}
								<Button variant="secondary" onClick={handleExportPng} disabled={isBusy}>
									{busy?.action === "png" && <Spinner className="mr-1" />}
									{busy?.action === "png" ? busy.step : "타임라인 카드 PNG ZIP"}
								</Button>
								{busy?.action === "image" && (
									<p className="text-muted-foreground text-xs">{busy.step}</p>
								)}
								<p className="text-muted-foreground text-xs">
									영상(MP4/WebM)은 오른쪽 위 Export 버튼으로 내보냅니다.
								</p>
							</div>
						</SectionContent>
					</Section>
					<MetaSection />
				</>
			)}
		</PanelView>
	);
}

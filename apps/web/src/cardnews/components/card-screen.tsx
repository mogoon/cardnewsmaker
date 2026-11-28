"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useAssetsPanelStore } from "@/components/editor/panels/assets/assets-panel-store";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useEditor } from "@/editor/use-editor";
import { downloadDeckCard, downloadDeckZip } from "@/cardnews/export";
import { prepareDeckLayout } from "@/cardnews/layout";
import { renderCardToCanvas } from "@/cardnews/preview";
import { flushDeck, useCardNewsStore } from "@/cardnews/store";
import { CARD_CANVAS_SIZES, type CardDeckStyle, type CardSlide } from "@/cardnews/types";
import { errorMessage, useCardActions, useCardDeck } from "@/cardnews/use-card-actions";
import {
	ApiKeySection,
	GenerateSection,
	MetaSection,
	SlideEditor,
	StyleSection,
} from "./sections";

const THUMB_WIDTH = 216;

function slideKey({
	slide,
	style,
	index,
	total,
}: {
	slide: CardSlide;
	style: CardDeckStyle;
	index: number;
	total: number;
}) {
	const image = slide.bgImage ? `${slide.bgImage.length}:${slide.bgImage.slice(-48)}` : "";
	return JSON.stringify([slide.title, slide.body, slide.bgColor, slide.textColor, image, style, index, total]);
}

/** Small JPEG previews of every card, re-rendered only for cards that changed. */
function useThumbnails({ slides, style }: { slides: CardSlide[]; style: CardDeckStyle }) {
	const [thumbs, setThumbs] = useState<Record<string, string>>({});
	const cache = useRef(new Map<string, { key: string; url: string }>());

	useEffect(() => {
		let cancelled = false;
		const timer = setTimeout(async () => {
			const layout = await prepareDeckLayout({ style });
			const full = document.createElement("canvas");
			const small = document.createElement("canvas");
			for (const [index, slide] of slides.entries()) {
				if (cancelled) return;
				const key = slideKey({ slide, style, index, total: slides.length });
				if (cache.current.get(slide.id)?.key === key) continue;
				try {
					await renderCardToCanvas({ layout, slide, index, total: slides.length, target: full });
				} catch {
					continue;
				}
				small.width = THUMB_WIDTH;
				small.height = Math.round((THUMB_WIDTH * full.height) / full.width);
				small.getContext("2d")?.drawImage(full, 0, 0, small.width, small.height);
				cache.current.set(slide.id, { key, url: small.toDataURL("image/jpeg", 0.8) });
				if (!cancelled) {
					setThumbs(Object.fromEntries([...cache.current].map(([id, v]) => [id, v.url])));
				}
			}
		}, 400);
		return () => {
			cancelled = true;
			clearTimeout(timer);
		};
	}, [slides, style]);

	return thumbs;
}

function CardPreview({
	slide,
	index,
	total,
	style,
}: {
	slide: CardSlide;
	index: number;
	total: number;
	style: CardDeckStyle;
}) {
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const [error, setError] = useState<string | null>(null);
	const size = CARD_CANVAS_SIZES[style.ratio];

	useEffect(() => {
		let cancelled = false;
		const timer = setTimeout(async () => {
			const canvas = canvasRef.current;
			if (!canvas) return;
			try {
				const layout = await prepareDeckLayout({ style });
				if (cancelled) return;
				await renderCardToCanvas({ layout, slide, index, total, target: canvas });
				if (!cancelled) setError(null);
			} catch (e) {
				if (!cancelled) setError(errorMessage(e));
			}
		}, 80);
		return () => {
			cancelled = true;
			clearTimeout(timer);
		};
	}, [slide, index, total, style]);

	return (
		<div className="relative mx-auto w-full max-w-[560px]">
			<canvas
				ref={canvasRef}
				width={size.width}
				height={size.height}
				className="bg-muted h-auto w-full rounded-md shadow-sm"
				style={{ aspectRatio: `${size.width} / ${size.height}` }}
				aria-label={`카드 ${index + 1} 미리보기`}
			/>
			{error && (
				<p className="text-destructive absolute inset-x-0 bottom-2 text-center text-xs">{error}</p>
			)}
		</div>
	);
}

export function CardScreen() {
	const router = useRouter();
	const projectId = useEditor((e) => e.project.getActive()?.metadata.id ?? null);
	const projectName = useEditor((e) => e.project.getActive()?.metadata.name ?? "");
	const deckReady = useCardDeck({ projectId });
	const slides = useCardNewsStore((s) => s.slides);
	const style = useCardNewsStore((s) => s.style);
	const selectedSlideId = useCardNewsStore((s) => s.selectedSlideId);
	const selectSlide = useCardNewsStore((s) => s.selectSlide);
	const addSlide = useCardNewsStore((s) => s.addSlide);
	const { busy, isBusy, run, generate, regenerateBackground } = useCardActions();
	const thumbs = useThumbnails({ slides, style });

	const selectedIndex = Math.max(
		0,
		slides.findIndex((slide) => slide.id === selectedSlideId),
	);
	const selected = slides[selectedIndex];

	const goToVideo = async () => {
		if (!projectId) return;
		await flushDeck().catch(() => undefined);
		useAssetsPanelStore.getState().setActiveTab("cardnews");
		router.push(
			slides.length > 0 ? `/editor/${projectId}?cards=apply` : `/editor/${projectId}`,
		);
	};

	const saveCurrent = () =>
		run("png", async () => {
			await downloadDeckCard({ slides, style, index: selectedIndex, projectName });
		});
	const saveAll = () =>
		run("zip", async (step) => {
			await downloadDeckZip({ slides, style, projectName, onProgress: step });
			toast.success(`PNG ${slides.length}장 저장 완료`);
		});

	return (
		<div className="bg-background flex min-h-screen flex-col">
			<header className="bg-background sticky top-0 z-10 flex h-14 items-center justify-between gap-2 border-b px-3">
				<div className="flex min-w-0 items-center gap-2">
					<Button variant="ghost" size="sm" asChild>
						<Link href="/projects" onClick={() => void flushDeck()}>
							← 프로젝트
						</Link>
					</Button>
					<span className="truncate text-sm font-medium">{projectName}</span>
				</div>
				<div className="flex items-center gap-1.5">
					<Button
						variant="outline"
						size="sm"
						onClick={saveCurrent}
						disabled={isBusy || !selected}
						className="hidden sm:inline-flex"
					>
						{busy?.action === "png" ? <Spinner /> : "PNG 저장"}
					</Button>
					<Button variant="outline" size="sm" onClick={saveAll} disabled={isBusy || slides.length === 0}>
						{busy?.action === "zip" ? busy.step || <Spinner /> : "전체 ZIP"}
					</Button>
					<Button size="sm" onClick={goToVideo} disabled={isBusy || !deckReady}>
						영상으로 편집
					</Button>
					<ThemeToggle />
				</div>
			</header>

			{!deckReady ? (
				<div className="flex flex-1 items-center justify-center">
					<Spinner />
				</div>
			) : (
				<div className="grid flex-1 gap-4 p-4 lg:grid-cols-[260px_minmax(0,1fr)_340px]">
					{/* slides + generation */}
					<aside className="order-2 flex min-w-0 flex-col gap-3 lg:order-1">
						<div className="flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible">
							{slides.map((slide, index) => (
								<button
									key={slide.id}
									type="button"
									onClick={() => selectSlide(slide.id)}
									className={`relative shrink-0 overflow-hidden rounded-md border-2 transition-colors ${
										index === selectedIndex ? "border-primary" : "border-transparent hover:border-border"
									}`}
									aria-label={`카드 ${index + 1} 선택`}
									aria-current={index === selectedIndex}
								>
									{thumbs[slide.id] ? (
										// eslint-disable-next-line @next/next/no-img-element -- generated data URL
										<img src={thumbs[slide.id]} alt="" className="block w-28 lg:w-full" />
									) : (
										<div
											className="bg-muted w-28 lg:w-full"
											style={{
												aspectRatio: `${CARD_CANVAS_SIZES[style.ratio].width} / ${CARD_CANVAS_SIZES[style.ratio].height}`,
											}}
										/>
									)}
									<span className="bg-background/80 absolute left-1 top-1 rounded px-1 text-[10px]">
										{index + 1}
									</span>
								</button>
							))}
							<Button
								variant="outline"
								className="h-auto min-h-16 w-28 shrink-0 lg:w-full"
								onClick={addSlide}
								disabled={isBusy}
							>
								+ 추가
							</Button>
						</div>
						<div className="rounded-md border">
							<GenerateSection busy={busy} onGenerate={generate} />
							<ApiKeySection />
						</div>
					</aside>

					{/* preview */}
					<main className="order-1 flex min-w-0 flex-col items-center gap-3 lg:order-2">
						{selected ? (
							<>
								<CardPreview slide={selected} index={selectedIndex} total={slides.length} style={style} />
								<div className="flex items-center gap-3 text-sm">
									<Button
										variant="ghost"
										size="sm"
										disabled={selectedIndex === 0}
										onClick={() => selectSlide(slides[selectedIndex - 1].id)}
										aria-label="이전 카드"
									>
										←
									</Button>
									<span className="text-muted-foreground tabular-nums">
										{selectedIndex + 1} / {slides.length}
									</span>
									<Button
										variant="ghost"
										size="sm"
										disabled={selectedIndex >= slides.length - 1}
										onClick={() => selectSlide(slides[selectedIndex + 1].id)}
										aria-label="다음 카드"
									>
										→
									</Button>
								</div>
								{busy?.action === "image" && (
									<p className="text-muted-foreground text-xs">{busy.step}</p>
								)}
							</>
						) : (
							<div className="text-muted-foreground flex aspect-square w-full max-w-[560px] flex-col items-center justify-center gap-2 rounded-md border border-dashed p-6 text-center text-sm">
								<p>아직 카드가 없습니다.</p>
								<p>AI로 생성하거나 “+ 추가”로 직접 만들어 보세요.</p>
							</div>
						)}
					</main>

					{/* editing */}
					<aside className="order-3 flex min-w-0 flex-col gap-3">
						{selected && (
							<SlideEditor
								key={selected.id}
								slide={selected}
								index={selectedIndex}
								total={slides.length}
								disabled={isBusy}
								onRegenerateImage={() => regenerateBackground(selected)}
							/>
						)}
						<div className="rounded-md border">
							<StyleSection collapsible={false} />
							<MetaSection />
						</div>
					</aside>
				</div>
			)}
		</div>
	);
}

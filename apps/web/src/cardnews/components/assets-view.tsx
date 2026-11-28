"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { PanelView } from "@/components/editor/panels/assets/views/base-panel";
import {
	Section,
	SectionContent,
	SectionField,
	SectionFields,
	SectionHeader,
	SectionTitle,
} from "@/components/section";
import { Button } from "@/components/ui/button";
import { FontPicker } from "@/components/ui/font-picker";
import { Input } from "@/components/ui/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useEditor } from "@/editor/use-editor";
import {
	CardNewsApiError,
	generateDeck,
	generateImage,
	getUserApiKeys,
	setUserApiKeys,
} from "@/cardnews/api";
import { readFileAsDataUrl } from "@/cardnews/background";
import { exportCardsAsPngZip } from "@/cardnews/export";
import { insertCardDeck } from "@/cardnews/insert";
import { findPlacedCards } from "@/cardnews/placement";
import { buildImagePrompt } from "@/cardnews/prompts";
import { createSlide, useCardNewsStore } from "@/cardnews/store";
import {
	CARD_CANVAS_SIZES,
	GEMINI_ASPECT,
	IMAGE_STYLE_LABELS,
	TONE_LABELS,
	type CardImageStyle,
	type CardRatio,
	type CardSlide,
	type CardTone,
} from "@/cardnews/types";

type Busy = { action: string; step: string } | null;

function errorMessage(error: unknown) {
	return error instanceof Error ? error.message : "알 수 없는 오류";
}

export function CardNewsView() {
	const editor = useEditor();
	const store = useCardNewsStore();
	const { form, style, slides, hashtags, caption } = store;
	const [busy, setBusy] = useState<Busy>(null);
	const isBusy = busy !== null;
	const projectId = useEditor((e) => e.project.getActive()?.metadata.id ?? null);
	const placement = projectId ? store.placements[projectId] : undefined;
	const placedCount = useEditor(
		(e) => findPlacedCards({ editor: e, placement })?.elements.length ?? 0,
	);

	const run = async (action: string, task: (step: (s: string) => void) => Promise<void>) => {
		setBusy({ action, step: "" });
		try {
			await task((step) => setBusy({ action, step }));
		} catch (error) {
			toast.error(errorMessage(error));
		} finally {
			setBusy(null);
		}
	};

	const generateBackgrounds = async ({
		targets,
		step,
	}: {
		targets: CardSlide[];
		step: (s: string) => void;
	}) => {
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
				toast.error(`카드 ${i + 1} 이미지: ${errorMessage(error)}`);
				if (error instanceof CardNewsApiError && error.isQuota) break;
			}
		}
		if (done) toast.success(`배경 이미지 ${done}장 생성 완료`);
	};

	const handleGenerate = () =>
		run("generate", async (step) => {
			if (!form.topic.trim()) throw new Error("주제를 입력하세요.");
			step("글 생성 중...");
			const deck = await generateDeck({
				topic: form.topic,
				count: form.count,
				tone: form.tone,
				withImagePrompts: form.withImages,
			});
			const nextSlides = deck.slides.map((s, index) =>
				createSlide({ index, ...s, dark: form.withImages }),
			);
			store.setSlides(nextSlides);
			store.setMeta({ hashtags: deck.hashtags, caption: deck.caption });
			toast.success(`${nextSlides.length}장 생성 완료`);
			if (form.withImages) {
				await generateBackgrounds({ targets: nextSlides, step });
			}
		});

	const handleInsert = (mode: "replace" | "append") =>
		run(mode, async (step) => {
			if (!projectId) throw new Error("열린 프로젝트가 없습니다.");
			const state = useCardNewsStore.getState();
			const next = await insertCardDeck({
				editor,
				slides: state.slides,
				style,
				previous: state.placements[projectId],
				mode,
				onProgress: step,
			});
			state.setPlacement(projectId, next);
			toast.success(
				mode === "replace" && placedCount > 0
					? "타임라인의 카드를 업데이트했습니다"
					: "타임라인에 카드를 배치했습니다",
			);
		});

	const handleExportPng = () =>
		run("png", async (step) => {
			const count = await exportCardsAsPngZip({ editor, onProgress: step });
			toast.success(`PNG ${count}장 저장 완료`);
		});

	const copy = async (text: string, label: string) => {
		await navigator.clipboard.writeText(text);
		toast.success(`${label} 복사 완료`);
	};

	return (
		<PanelView title="카드뉴스" contentClassName="px-0 pb-6">
			<ApiKeySection />

			<Section sectionKey="cardnews-generate">
				<SectionHeader>
					<SectionTitle>AI 생성</SectionTitle>
				</SectionHeader>
				<SectionContent>
					<SectionFields>
						<SectionField label="주제">
							<Textarea
								value={form.topic}
								placeholder="예: 겨울철 건강 관리 팁"
								rows={3}
								onChange={(e) => store.setForm({ topic: e.target.value })}
							/>
						</SectionField>
						<div className="grid grid-cols-2 gap-2">
							<SectionField label="장수">
								<Select
									value={String(form.count)}
									onValueChange={(v) => store.setForm({ count: Number(v) })}
								>
									<SelectTrigger>
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										{[3, 4, 5, 6, 7, 8, 10].map((n) => (
											<SelectItem key={n} value={String(n)}>
												{n}장
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</SectionField>
							<SectionField label="톤">
								<Select
									value={form.tone}
									onValueChange={(v) => store.setForm({ tone: v as CardTone })}
								>
									<SelectTrigger>
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										{Object.entries(TONE_LABELS).map(([value, label]) => (
											<SelectItem key={value} value={value}>
												{label}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</SectionField>
						</div>
						<label className="flex items-center justify-between text-sm">
							AI 배경 이미지 (Gemini)
							<Switch
								checked={form.withImages}
								onCheckedChange={(checked) => store.setForm({ withImages: checked })}
							/>
						</label>
						<SectionField label="이미지 스타일">
							<Select
								value={form.imageStyle}
								onValueChange={(v) =>
									store.setForm({ imageStyle: v as CardImageStyle })
								}
							>
								<SelectTrigger>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									{Object.entries(IMAGE_STYLE_LABELS).map(([value, label]) => (
										<SelectItem key={value} value={value}>
											{label}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</SectionField>
						<Button onClick={handleGenerate} disabled={isBusy}>
							{busy?.action === "generate" && <Spinner className="mr-1" />}
							{busy?.action === "generate" ? busy.step : "✦ 카드뉴스 생성"}
						</Button>
					</SectionFields>
				</SectionContent>
			</Section>

			<Section sectionKey="cardnews-style" collapsible>
				<SectionHeader>
					<SectionTitle>카드 스타일</SectionTitle>
				</SectionHeader>
				<SectionContent>
					<SectionFields>
						<div className="grid grid-cols-2 gap-2">
							<SectionField label="비율">
								<Select
									value={style.ratio}
									onValueChange={(v) => store.setStyle({ ratio: v as CardRatio })}
								>
									<SelectTrigger>
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										{Object.entries(CARD_CANVAS_SIZES).map(([value, size]) => (
											<SelectItem key={value} value={value}>
												{size.label}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</SectionField>
							<SectionField label="정렬">
								<Select
									value={style.align}
									onValueChange={(v) =>
										store.setStyle({ align: v as "left" | "center" })
									}
								>
									<SelectTrigger>
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										<SelectItem value="center">가운데</SelectItem>
										<SelectItem value="left">왼쪽</SelectItem>
									</SelectContent>
								</Select>
							</SectionField>
						</div>
						<SectionField label="폰트">
							<FontPicker
								defaultValue={style.fontFamily}
								onValueChange={(fontFamily) => store.setStyle({ fontFamily })}
							/>
						</SectionField>
						<div className="grid grid-cols-2 gap-2">
							<SectionField label="장당 시간(초)">
								<Input
									type="number"
									min={1}
									max={30}
									step={0.5}
									value={style.secondsPerSlide}
									onChange={(e) =>
										store.setStyle({
											secondsPerSlide: Math.max(1, Number(e.target.value) || 1),
										})
									}
								/>
							</SectionField>
							<SectionField label={`이미지 어둡게 ${style.overlay}%`}>
								<input
									type="range"
									min={0}
									max={80}
									value={style.overlay}
									className="h-9 w-full"
									onChange={(e) => store.setStyle({ overlay: Number(e.target.value) })}
								/>
							</SectionField>
						</div>
						<div className="grid grid-cols-2 items-end gap-2">
							<SectionField label="뱃지">
								<Input
									value={style.badge}
									placeholder="비우면 숨김"
									onChange={(e) => store.setStyle({ badge: e.target.value })}
								/>
							</SectionField>
							<label className="flex h-9 items-center justify-between text-sm">
								페이지 번호
								<Switch
									checked={style.showPageNumber}
									onCheckedChange={(checked) =>
										store.setStyle({ showPageNumber: checked })
									}
								/>
							</label>
						</div>
					</SectionFields>
				</SectionContent>
			</Section>

			<Section sectionKey="cardnews-slides">
				<SectionHeader>
					<SectionTitle>슬라이드 {slides.length ? `(${slides.length})` : ""}</SectionTitle>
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
								onRegenerateImage={() =>
									run("image", (step) =>
										generateBackgrounds({ targets: [slide], step }),
									)
								}
							/>
						))}
						<Button variant="outline" onClick={store.addSlide} disabled={isBusy}>
							+ 슬라이드 추가
						</Button>
						<Button
							onClick={() => handleInsert("replace")}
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
									onClick={() => handleInsert("append")}
									disabled={isBusy || slides.length === 0}
								>
									{busy?.action === "append" ? busy.step : "뒤에 새로 추가"}
								</Button>
							</>
						)}
						<Button variant="secondary" onClick={handleExportPng} disabled={isBusy}>
							{busy?.action === "png" && <Spinner className="mr-1" />}
							{busy?.action === "png" ? busy.step : "카드 PNG ZIP 내보내기"}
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

			{(hashtags.length > 0 || caption) && (
				<Section sectionKey="cardnews-meta">
					<SectionHeader>
						<SectionTitle>캡션 · 해시태그</SectionTitle>
					</SectionHeader>
					<SectionContent>
						<SectionFields>
							<SectionField label="캡션">
								<Textarea
									value={caption}
									rows={4}
									onChange={(e) => store.setMeta({ hashtags, caption: e.target.value })}
								/>
								<Button variant="outline" size="sm" onClick={() => copy(caption, "캡션")}>
									캡션 복사
								</Button>
							</SectionField>
							<SectionField label="해시태그">
								<p className="text-sm break-words">
									{hashtags.map((t) => (t.startsWith("#") ? t : `#${t}`)).join(" ")}
								</p>
								<Button
									variant="outline"
									size="sm"
									onClick={() =>
										copy(
											hashtags.map((t) => (t.startsWith("#") ? t : `#${t}`)).join(" "),
											"해시태그",
										)
									}
								>
									해시태그 복사
								</Button>
							</SectionField>
						</SectionFields>
					</SectionContent>
				</Section>
			)}
		</PanelView>
	);
}

function SlideEditor({
	slide,
	index,
	total,
	disabled,
	onRegenerateImage,
}: {
	slide: CardSlide;
	index: number;
	total: number;
	disabled: boolean;
	onRegenerateImage: () => void;
}) {
	const { updateSlide, removeSlide, moveSlide } = useCardNewsStore();
	const fileInputRef = useRef<HTMLInputElement>(null);

	const handleUpload = async (file: File | undefined) => {
		if (!file) return;
		const bgImage = await readFileAsDataUrl({ file });
		updateSlide(slide.id, { bgImage, textColor: "#FFFFFF" });
	};

	return (
		<div className="flex flex-col gap-2 rounded-md border p-2">
			<div className="flex items-center justify-between">
				<span className="text-muted-foreground text-xs font-medium">
					{index === 0 ? "표지" : `카드 ${index + 1}`}
				</span>
				<div className="flex gap-1">
					<Button
						variant="ghost"
						size="sm"
						disabled={disabled || index === 0}
						onClick={() => moveSlide(slide.id, -1)}
						aria-label="위로"
					>
						↑
					</Button>
					<Button
						variant="ghost"
						size="sm"
						disabled={disabled || index === total - 1}
						onClick={() => moveSlide(slide.id, 1)}
						aria-label="아래로"
					>
						↓
					</Button>
					<Button
						variant="ghost"
						size="sm"
						disabled={disabled}
						onClick={() => removeSlide(slide.id)}
						aria-label="삭제"
					>
						✕
					</Button>
				</div>
			</div>
			<Input
				value={slide.title}
				placeholder="제목"
				onChange={(e) => updateSlide(slide.id, { title: e.target.value })}
			/>
			<Textarea
				value={slide.body}
				placeholder="본문"
				rows={3}
				onChange={(e) => updateSlide(slide.id, { body: e.target.value })}
			/>
			<div className="flex items-center gap-2">
				<label className="flex items-center gap-1 text-xs">
					배경
					<input
						type="color"
						value={slide.bgColor}
						onChange={(e) => updateSlide(slide.id, { bgColor: e.target.value })}
					/>
				</label>
				<label className="flex items-center gap-1 text-xs">
					글자
					<input
						type="color"
						value={slide.textColor}
						onChange={(e) => updateSlide(slide.id, { textColor: e.target.value })}
					/>
				</label>
				{slide.bgImage && (
					// eslint-disable-next-line @next/next/no-img-element -- local data URL preview
					<img
						src={slide.bgImage}
						alt=""
						className="ml-auto size-8 rounded object-cover"
					/>
				)}
			</div>
			<div className="flex flex-wrap gap-1">
				<Button variant="outline" size="sm" disabled={disabled} onClick={onRegenerateImage}>
					AI 배경
				</Button>
				<Button
					variant="outline"
					size="sm"
					disabled={disabled}
					onClick={() => fileInputRef.current?.click()}
				>
					이미지 업로드
				</Button>
				{slide.bgImage && (
					<Button
						variant="ghost"
						size="sm"
						disabled={disabled}
						onClick={() => updateSlide(slide.id, { bgImage: undefined })}
					>
						이미지 제거
					</Button>
				)}
				<input
					ref={fileInputRef}
					type="file"
					accept="image/*"
					className="hidden"
					onChange={(e) => {
						void handleUpload(e.target.files?.[0]);
						e.target.value = "";
					}}
				/>
			</div>
		</div>
	);
}

function ApiKeySection() {
	const [keys, setKeys] = useState(() => getUserApiKeys());

	return (
		<Section sectionKey="cardnews-keys" collapsible defaultOpen={false}>
			<SectionHeader>
				<SectionTitle>API 키</SectionTitle>
			</SectionHeader>
			<SectionContent>
				<SectionFields>
					<p className="text-muted-foreground text-xs">
						비워두면 서버에 설정된 키를 씁니다. 입력한 키는 이 브라우저에만
						저장되고 요청할 때 서버를 거쳐 전달됩니다.
					</p>
					<SectionField label="Anthropic (글 생성)">
						<Input
							type="password"
							value={keys.anthropic}
							placeholder="sk-ant-..."
							onChange={(e) => setKeys({ ...keys, anthropic: e.target.value })}
						/>
					</SectionField>
					<SectionField label="Gemini (배경 이미지)">
						<Input
							type="password"
							value={keys.gemini}
							placeholder="AIza..."
							onChange={(e) => setKeys({ ...keys, gemini: e.target.value })}
						/>
					</SectionField>
					<Button
						variant="outline"
						size="sm"
						onClick={() => {
							setUserApiKeys(keys);
							toast.success("API 키 저장 완료");
						}}
					>
						저장
					</Button>
				</SectionFields>
			</SectionContent>
		</Section>
	);
}

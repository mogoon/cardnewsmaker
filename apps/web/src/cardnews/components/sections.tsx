"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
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
import { getUserApiKeys, setUserApiKeys } from "@/cardnews/api";
import { readFileAsDataUrl } from "@/cardnews/background";
import { useCardNewsStore } from "@/cardnews/store";
import {
	CARD_CANVAS_SIZES,
	IMAGE_STYLE_LABELS,
	TONE_LABELS,
	type CardImageStyle,
	type CardRatio,
	type CardSlide,
	type CardTone,
} from "@/cardnews/types";
import type { Busy } from "@/cardnews/use-card-actions";

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

function formatHashtags({ hashtags }: { hashtags: string[] }) {
	return hashtags.map((t) => (t.startsWith("#") ? t : `#${t}`)).join(" ");
}

export function ApiKeySection() {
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
							autoComplete="off"
							value={keys.anthropic}
							placeholder="sk-ant-..."
							onChange={(e) => setKeys({ ...keys, anthropic: e.target.value })}
						/>
					</SectionField>
					<SectionField label="Gemini (배경 이미지)">
						<Input
							type="password"
							autoComplete="off"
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

export function GenerateSection({
	busy,
	onGenerate,
}: {
	busy: Busy;
	onGenerate: () => void;
}) {
	const form = useCardNewsStore((s) => s.form);
	const setForm = useCardNewsStore((s) => s.setForm);

	return (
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
							maxLength={500}
							onChange={(e) => setForm({ topic: e.target.value })}
						/>
					</SectionField>
					<div className="grid grid-cols-2 gap-2">
						<SectionField label="장수">
							<Select
								value={String(form.count)}
								onValueChange={(v) => setForm({ count: Number(v) })}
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
								onValueChange={(v) => setForm({ tone: v as CardTone })}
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
							onCheckedChange={(checked) => setForm({ withImages: checked })}
						/>
					</label>
					<SectionField label="이미지 스타일">
						<Select
							value={form.imageStyle}
							onValueChange={(v) => setForm({ imageStyle: v as CardImageStyle })}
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
					<Button onClick={onGenerate} disabled={busy !== null}>
						{busy?.action === "generate" && <Spinner className="mr-1" />}
						{busy?.action === "generate" ? busy.step : "✦ 카드뉴스 생성"}
					</Button>
				</SectionFields>
			</SectionContent>
		</Section>
	);
}

export function StyleSection({ collapsible = true }: { collapsible?: boolean }) {
	const style = useCardNewsStore((s) => s.style);
	const setStyle = useCardNewsStore((s) => s.setStyle);

	return (
		<Section sectionKey="cardnews-style" collapsible={collapsible}>
			<SectionHeader>
				<SectionTitle>카드 스타일</SectionTitle>
			</SectionHeader>
			<SectionContent>
				<SectionFields>
					<div className="grid grid-cols-2 gap-2">
						<SectionField label="비율">
							<Select
								value={style.ratio}
								onValueChange={(v) => setStyle({ ratio: v as CardRatio })}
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
								onValueChange={(v) => setStyle({ align: v as "left" | "center" })}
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
							key={style.fontFamily}
							defaultValue={style.fontFamily}
							onValueChange={(fontFamily) => setStyle({ fontFamily })}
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
									setStyle({
										secondsPerSlide: Math.min(
											30,
											Math.max(1, Number(e.target.value) || 1),
										),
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
								onChange={(e) => setStyle({ overlay: Number(e.target.value) })}
							/>
						</SectionField>
					</div>
					<div className="grid grid-cols-2 items-end gap-2">
						<SectionField label="뱃지">
							<Input
								value={style.badge}
								maxLength={40}
								placeholder="비우면 숨김"
								onChange={(e) => setStyle({ badge: e.target.value })}
							/>
						</SectionField>
						<label className="flex h-9 items-center justify-between text-sm">
							페이지 번호
							<Switch
								checked={style.showPageNumber}
								onCheckedChange={(checked) => setStyle({ showPageNumber: checked })}
							/>
						</label>
					</div>
				</SectionFields>
			</SectionContent>
		</Section>
	);
}

export function SlideEditor({
	slide,
	index,
	total,
	disabled,
	onRegenerateImage,
	showHeader = true,
}: {
	slide: CardSlide;
	index: number;
	total: number;
	disabled: boolean;
	onRegenerateImage: () => void;
	showHeader?: boolean;
}) {
	const updateSlide = useCardNewsStore((s) => s.updateSlide);
	const removeSlide = useCardNewsStore((s) => s.removeSlide);
	const moveSlide = useCardNewsStore((s) => s.moveSlide);
	const fileInputRef = useRef<HTMLInputElement>(null);

	const handleUpload = async (file: File | undefined) => {
		if (!file) return;
		if (!file.type.startsWith("image/")) {
			toast.error("이미지 파일만 올릴 수 있습니다.");
			return;
		}
		if (file.size > MAX_UPLOAD_BYTES) {
			toast.error("이미지는 15MB 이하만 올릴 수 있습니다.");
			return;
		}
		const bgImage = await readFileAsDataUrl({ file });
		updateSlide(slide.id, { bgImage, textColor: "#FFFFFF" });
	};

	return (
		<div className="flex flex-col gap-2 rounded-md border p-2">
			{showHeader && (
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
			)}
			<Input
				value={slide.title}
				placeholder="제목"
				maxLength={200}
				onChange={(e) => updateSlide(slide.id, { title: e.target.value })}
			/>
			<Textarea
				value={slide.body}
				placeholder="본문"
				rows={4}
				maxLength={2000}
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
					<img src={slide.bgImage} alt="" className="ml-auto size-8 rounded object-cover" />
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

export function MetaSection() {
	const hashtags = useCardNewsStore((s) => s.hashtags);
	const caption = useCardNewsStore((s) => s.caption);
	const setMeta = useCardNewsStore((s) => s.setMeta);
	if (hashtags.length === 0 && !caption) return null;

	const copy = async (text: string, label: string) => {
		try {
			await navigator.clipboard.writeText(text);
			toast.success(`${label} 복사 완료`);
		} catch {
			toast.error("클립보드에 복사하지 못했습니다.");
		}
	};

	return (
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
							onChange={(e) => setMeta({ hashtags, caption: e.target.value })}
						/>
						<Button variant="outline" size="sm" onClick={() => copy(caption, "캡션")}>
							캡션 복사
						</Button>
					</SectionField>
					<SectionField label="해시태그">
						<p className="text-sm break-words">{formatHashtags({ hashtags })}</p>
						<Button
							variant="outline"
							size="sm"
							onClick={() => copy(formatHashtags({ hashtags }), "해시태그")}
						>
							해시태그 복사
						</Button>
					</SectionField>
				</SectionFields>
			</SectionContent>
		</Section>
	);
}

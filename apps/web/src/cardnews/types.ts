export type CardTone = "informative" | "inspiring" | "casual" | "professional";

export type CardRatio = "1x1" | "3x4" | "9x16";

export type CardImageStyle =
	| "photo-scene"
	| "photo-object"
	| "photo-person"
	| "illustration"
	| "flat"
	| "watercolor"
	| "gradient"
	| "minimal";

export interface CardSlide {
	id: string;
	title: string;
	body: string;
	imagePrompt?: string;
	/** data: URL of the generated or uploaded background image */
	bgImage?: string;
	bgColor: string;
	textColor: string;
}

export interface CardDeckStyle {
	ratio: CardRatio;
	fontFamily: string;
	/** seconds each slide stays on screen in the timeline */
	secondsPerSlide: number;
	/** 0–100, darkness applied over background images */
	overlay: number;
	badge: string;
	showPageNumber: boolean;
	align: "left" | "center";
}

export interface GeneratedDeck {
	slides: Array<{ title: string; body: string; imagePrompt?: string }>;
	hashtags: string[];
	caption: string;
}

export const CARD_CANVAS_SIZES: Record<
	CardRatio,
	{ width: number; height: number; label: string }
> = {
	"1x1": { width: 1080, height: 1080, label: "1:1 피드" },
	"3x4": { width: 1080, height: 1440, label: "3:4 피드" },
	"9x16": { width: 1080, height: 1920, label: "9:16 릴스" },
};

export const GEMINI_ASPECT: Record<CardRatio, string> = {
	"1x1": "1:1",
	"3x4": "3:4",
	"9x16": "9:16",
};

export const TONE_LABELS: Record<CardTone, string> = {
	informative: "정보 전달형",
	inspiring: "감성/영감",
	casual: "친근한 일상",
	professional: "전문/비즈니스",
};

export const IMAGE_STYLE_LABELS: Record<CardImageStyle, string> = {
	"photo-scene": "사진 — 풍경/장면",
	"photo-object": "사진 — 사물/음식",
	"photo-person": "사진 — 인물/라이프",
	illustration: "일러스트 — 장면",
	flat: "일러스트 — 플랫/아이콘",
	watercolor: "수채화",
	gradient: "그라데이션",
	minimal: "미니멀",
};

export const PASTEL_BACKGROUNDS = [
	"#FFFFFF",
	"#F5F0E8",
	"#E8F0F5",
	"#E8F2EB",
	"#F5E8E8",
];

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { generateUUID } from "@/utils/id";
import type { CardPlacement } from "./placement";
import {
	PASTEL_BACKGROUNDS,
	type CardDeckStyle,
	type CardImageStyle,
	type CardSlide,
	type CardTone,
} from "./types";

export interface CardNewsForm {
	topic: string;
	count: number;
	tone: CardTone;
	withImages: boolean;
	imageStyle: CardImageStyle;
}

interface CardNewsStore {
	form: CardNewsForm;
	style: CardDeckStyle;
	slides: CardSlide[];
	hashtags: string[];
	caption: string;
	/** last timeline placement per project id */
	placements: Record<string, CardPlacement>;
	setForm: (patch: Partial<CardNewsForm>) => void;
	setStyle: (patch: Partial<CardDeckStyle>) => void;
	setSlides: (slides: CardSlide[]) => void;
	updateSlide: (id: string, patch: Partial<CardSlide>) => void;
	addSlide: () => void;
	removeSlide: (id: string) => void;
	moveSlide: (id: string, offset: -1 | 1) => void;
	setMeta: (meta: { hashtags: string[]; caption: string }) => void;
	setPlacement: (projectId: string, placement: CardPlacement) => void;
}

export function createSlide({
	index,
	title = "",
	body = "",
	imagePrompt,
	dark = false,
}: {
	index: number;
	title?: string;
	body?: string;
	imagePrompt?: string;
	dark?: boolean;
}): CardSlide {
	return {
		id: generateUUID(),
		title,
		body,
		imagePrompt,
		bgColor: dark ? "#111111" : PASTEL_BACKGROUNDS[index % PASTEL_BACKGROUNDS.length],
		textColor: dark ? "#FFFFFF" : "#1A1916",
	};
}

export const useCardNewsStore = create<CardNewsStore>()(
	persist(
		(set) => ({
			form: {
				topic: "",
				count: 5,
				tone: "informative",
				withImages: false,
				imageStyle: "minimal",
			},
			style: {
				ratio: "1x1",
				fontFamily: "Noto Sans KR",
				secondsPerSlide: 3,
				overlay: 40,
				badge: "CARD",
				showPageNumber: true,
				align: "center",
			},
			slides: [],
			hashtags: [],
			caption: "",
			placements: {},
			setForm: (patch) => set((s) => ({ form: { ...s.form, ...patch } })),
			setStyle: (patch) => set((s) => ({ style: { ...s.style, ...patch } })),
			setSlides: (slides) => set({ slides }),
			updateSlide: (id, patch) =>
				set((s) => ({
					slides: s.slides.map((slide) =>
						slide.id === id ? { ...slide, ...patch } : slide,
					),
				})),
			addSlide: () =>
				set((s) => ({
					slides: [...s.slides, createSlide({ index: s.slides.length })],
				})),
			removeSlide: (id) =>
				set((s) => ({ slides: s.slides.filter((slide) => slide.id !== id) })),
			moveSlide: (id, offset) =>
				set((s) => {
					const from = s.slides.findIndex((slide) => slide.id === id);
					const to = from + offset;
					if (from < 0 || to < 0 || to >= s.slides.length) return s;
					const slides = [...s.slides];
					[slides[from], slides[to]] = [slides[to], slides[from]];
					return { slides };
				}),
			setMeta: ({ hashtags, caption }) => set({ hashtags, caption }),
			setPlacement: (projectId, placement) =>
				set((s) => ({ placements: { ...s.placements, [projectId]: placement } })),
		}),
		{
			name: "cardnews-panel",
			// background images are large data URLs; keep them out of localStorage
			partialize: (s) => ({
				form: s.form,
				style: s.style,
				slides: s.slides.map(({ bgImage: _bgImage, ...slide }) => slide),
				hashtags: s.hashtags,
				caption: s.caption,
				placements: s.placements,
			}),
		},
	),
);

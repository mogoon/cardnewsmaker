import { create } from "zustand";
import { persist } from "zustand/middleware";
import { generateUUID } from "@/utils/id";
import { deleteDecks, loadDeck, saveDeck, type CardDeck } from "./deck-storage";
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

type DeckStatus = "idle" | "loading" | "ready";

interface CardNewsStore {
	/* preferences shared by every project (localStorage) */
	form: CardNewsForm;
	/** style a new deck starts with: the last one used */
	defaultStyle: CardDeckStyle;

	/* the open project's deck (IndexedDB, autosaved) */
	projectId: string | null;
	deckStatus: DeckStatus;
	style: CardDeckStyle;
	slides: CardSlide[];
	hashtags: string[];
	caption: string;
	placement: CardPlacement | undefined;
	selectedSlideId: string | null;

	setForm: (patch: Partial<CardNewsForm>) => void;
	setStyle: (patch: Partial<CardDeckStyle>) => void;
	setSlides: (slides: CardSlide[]) => void;
	updateSlide: (id: string, patch: Partial<CardSlide>) => void;
	addSlide: () => void;
	removeSlide: (id: string) => void;
	moveSlide: (id: string, offset: -1 | 1) => void;
	selectSlide: (id: string | null) => void;
	setMeta: (meta: { hashtags: string[]; caption: string }) => void;
	setPlacement: (placement: CardPlacement) => void;
}

const DEFAULT_STYLE: CardDeckStyle = {
	ratio: "1x1",
	fontFamily: "Noto Sans KR",
	secondsPerSlide: 3,
	overlay: 40,
	badge: "CARD",
	showPageNumber: true,
	align: "center",
};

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
			defaultStyle: DEFAULT_STYLE,
			projectId: null,
			deckStatus: "idle",
			style: DEFAULT_STYLE,
			slides: [],
			hashtags: [],
			caption: "",
			placement: undefined,
			selectedSlideId: null,
			setForm: (patch) => set((s) => ({ form: { ...s.form, ...patch } })),
			setStyle: (patch) =>
				set((s) => {
					const style = { ...s.style, ...patch };
					return { style, defaultStyle: style };
				}),
			setSlides: (slides) =>
				set({ slides, selectedSlideId: slides[0]?.id ?? null }),
			updateSlide: (id, patch) =>
				set((s) => ({
					slides: s.slides.map((slide) =>
						slide.id === id ? { ...slide, ...patch } : slide,
					),
				})),
			addSlide: () =>
				set((s) => {
					const slide = createSlide({ index: s.slides.length });
					return { slides: [...s.slides, slide], selectedSlideId: slide.id };
				}),
			removeSlide: (id) =>
				set((s) => {
					const index = s.slides.findIndex((slide) => slide.id === id);
					const slides = s.slides.filter((slide) => slide.id !== id);
					const selectedSlideId =
						s.selectedSlideId === id
							? (slides[Math.min(index, slides.length - 1)]?.id ?? null)
							: s.selectedSlideId;
					return { slides, selectedSlideId };
				}),
			moveSlide: (id, offset) =>
				set((s) => {
					const from = s.slides.findIndex((slide) => slide.id === id);
					const to = from + offset;
					if (from < 0 || to < 0 || to >= s.slides.length) return s;
					const slides = [...s.slides];
					[slides[from], slides[to]] = [slides[to], slides[from]];
					return { slides };
				}),
			selectSlide: (id) => set({ selectedSlideId: id }),
			setMeta: ({ hashtags, caption }) => set({ hashtags, caption }),
			setPlacement: (placement) => set({ placement }),
		}),
		{
			name: "cardnews-prefs",
			partialize: (s) => ({ form: s.form, defaultStyle: s.defaultStyle }),
		},
	),
);

/* ─── deck persistence ─── */

const SAVE_DELAY_MS = 400;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let loadToken = 0;

function currentDeck(): CardDeck | null {
	const s = useCardNewsStore.getState();
	if (!s.projectId || s.deckStatus !== "ready") return null;
	return {
		projectId: s.projectId,
		slides: s.slides,
		style: s.style,
		hashtags: s.hashtags,
		caption: s.caption,
		placement: s.placement,
		updatedAt: Date.now(),
	};
}

/** Writes the open deck now instead of waiting for the autosave. */
export async function flushDeck(): Promise<void> {
	if (saveTimer) {
		clearTimeout(saveTimer);
		saveTimer = null;
	}
	const deck = currentDeck();
	if (deck) await saveDeck({ deck });
}

function scheduleSave() {
	if (saveTimer) clearTimeout(saveTimer);
	saveTimer = setTimeout(() => {
		saveTimer = null;
		const deck = currentDeck();
		if (deck) {
			saveDeck({ deck }).catch((error) =>
				console.error("Failed to save card deck:", error),
			);
		}
	}, SAVE_DELAY_MS);
}

if (typeof window !== "undefined") {
	useCardNewsStore.subscribe((state, previous) => {
		if (state.deckStatus !== "ready" || previous.deckStatus !== "ready") return;
		if (state.projectId !== previous.projectId) return;
		if (
			state.slides !== previous.slides ||
			state.style !== previous.style ||
			state.hashtags !== previous.hashtags ||
			state.caption !== previous.caption ||
			state.placement !== previous.placement
		) {
			scheduleSave();
		}
	});
}

/**
 * Decks used to live in one global localStorage entry ("cardnews-panel")
 * before they were stored per project. Hand that deck to the project it was
 * placed into, so nothing made with the earlier version is lost.
 */
function takeLegacyDeck({ projectId }: { projectId: string }): Partial<CardDeck> | null {
	try {
		const raw = localStorage.getItem("cardnews-panel");
		if (!raw) return null;
		const legacy = JSON.parse(raw)?.state;
		const placement = legacy?.placements?.[projectId];
		if (!placement || !Array.isArray(legacy?.slides)) return null;
		localStorage.removeItem("cardnews-panel");
		return {
			slides: legacy.slides,
			style: legacy.style,
			hashtags: legacy.hashtags ?? [],
			caption: legacy.caption ?? "",
			placement,
		};
	} catch {
		return null;
	}
}

/** Loads the deck of a project into the store (once per project). */
export async function openDeck({ projectId }: { projectId: string }): Promise<void> {
	const state = useCardNewsStore.getState();
	if (state.projectId === projectId && state.deckStatus !== "idle") return;

	await flushDeck().catch(() => undefined);
	const token = ++loadToken;
	useCardNewsStore.setState({ projectId, deckStatus: "loading" });

	let deck: Partial<CardDeck> | null = null;
	try {
		deck = (await loadDeck({ projectId })) ?? takeLegacyDeck({ projectId });
	} catch (error) {
		console.error("Failed to load card deck:", error);
	}
	if (token !== loadToken) return;

	const { defaultStyle } = useCardNewsStore.getState();
	const slides = deck?.slides ?? [];
	useCardNewsStore.setState({
		deckStatus: "ready",
		slides,
		style: { ...DEFAULT_STYLE, ...defaultStyle, ...deck?.style },
		hashtags: deck?.hashtags ?? [],
		caption: deck?.caption ?? "",
		placement: deck?.placement,
		selectedSlideId: slides[0]?.id ?? null,
	});
	// persist a migrated legacy deck right away
	if (deck && !deck.updatedAt) await flushDeck().catch(() => undefined);
}

/**
 * Project deletion hook: drop the open deck first so a pending autosave
 * cannot write a deleted project's deck back.
 */
export async function forgetDecks({ projectIds }: { projectIds: string[] }): Promise<void> {
	const state = useCardNewsStore.getState();
	if (state.projectId && projectIds.includes(state.projectId)) {
		if (saveTimer) {
			clearTimeout(saveTimer);
			saveTimer = null;
		}
		loadToken++;
		useCardNewsStore.setState({
			projectId: null,
			deckStatus: "idle",
			slides: [],
			hashtags: [],
			caption: "",
			placement: undefined,
			selectedSlideId: null,
		});
	}
	await deleteDecks({ projectIds });
}

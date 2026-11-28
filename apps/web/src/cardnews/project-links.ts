"use client";

import { useEffect } from "react";
import { create } from "zustand";
import type { EditorCore } from "@/core";
import { listDeckProjectIds, saveDeck } from "./deck-storage";
import { useCardNewsStore } from "./store";

const useDeckProjectIds = create<{
	ids: Set<string> | null;
	refresh: () => Promise<void>;
}>((set) => ({
	ids: null,
	refresh: async () => set({ ids: await listDeckProjectIds() }),
}));

/** Card projects open in the card screen, everything else in the video editor. */
export function useProjectHref({ projectId }: { projectId: string }): string {
	const ids = useDeckProjectIds((s) => s.ids);
	const refresh = useDeckProjectIds((s) => s.refresh);
	useEffect(() => {
		if (ids === null) void refresh();
	}, [ids, refresh]);
	return ids?.has(projectId) ? `/cards/${projectId}` : `/editor/${projectId}`;
}

/** Refresh after decks were created or removed outside this page. */
export function useRefreshDeckProjectIds() {
	const refresh = useDeckProjectIds((s) => s.refresh);
	useEffect(() => {
		void refresh();
	}, [refresh]);
}

/** New project that starts in the card screen with an empty deck. */
export async function createCardProject({ editor }: { editor: EditorCore }): Promise<string> {
	const projectId = await editor.project.createNewProject({ name: "새 카드뉴스" });
	await saveDeck({
		deck: {
			projectId,
			slides: [],
			style: useCardNewsStore.getState().defaultStyle,
			hashtags: [],
			caption: "",
			updatedAt: Date.now(),
		},
	});
	return projectId;
}

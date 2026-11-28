import type { EditorCore } from "@/core";
import { hasMediaId } from "@/timeline/element-utils";
import type { MediaTime } from "@/wasm";

export type CardTrackRole = "title" | "body" | "badge" | "page";

/**
 * What one "타임라인에 배치" put on the timeline, kept per project so the
 * next placement can replace those elements instead of adding a second deck.
 *
 * Ids of a previous placement are kept for one more round: undoing an update
 * brings the older elements back, and they still have to be recognised.
 */
export interface CardPlacement {
	sceneId: string;
	elementIds: string[];
	mediaIds: string[];
	/** partial: records saved before a role existed lack its key */
	trackIds: Partial<Record<CardTrackRole, string[]>>;
}

export interface PlacedCards {
	elements: Array<{ trackId: string; elementId: string; startTime: MediaTime }>;
	/** card media assets no element outside the deck still uses */
	removableMediaIds: string[];
	trackIds: Record<CardTrackRole, string | null>;
}

export function findPlacedCards({
	editor,
	placement,
}: {
	editor: EditorCore;
	placement: CardPlacement | undefined;
}): PlacedCards | null {
	if (!placement) return null;
	const scene = editor.scenes.getActiveSceneOrNull();
	if (!scene || scene.id !== placement.sceneId) return null;

	const cardElementIds = new Set(placement.elementIds);
	const cardMediaIds = new Set(placement.mediaIds);
	const mediaUsedElsewhere = new Set<string>();
	const elements: PlacedCards["elements"] = [];

	const { overlay, main, audio } = scene.tracks;
	for (const track of [...overlay, main, ...audio]) {
		for (const element of track.elements) {
			if (cardElementIds.has(element.id)) {
				elements.push({
					trackId: track.id,
					elementId: element.id,
					startTime: element.startTime,
				});
			} else if (hasMediaId(element) && cardMediaIds.has(element.mediaId)) {
				mediaUsedElsewhere.add(element.mediaId);
			}
		}
	}

	const assetIds = new Set(editor.media.getAssets().map((asset) => asset.id));
	const removableMediaIds = placement.mediaIds.filter(
		(id) => assetIds.has(id) && !mediaUsedElsewhere.has(id),
	);

	const textTrackIds = new Set(
		overlay.filter((track) => track.type === "text").map((track) => track.id),
	);
	const pickTrack = (role: CardTrackRole) =>
		placement.trackIds[role]?.find((id) => textTrackIds.has(id)) ?? null;

	return {
		elements,
		removableMediaIds,
		trackIds: {
			title: pickTrack("title"),
			body: pickTrack("body"),
			badge: pickTrack("badge"),
			page: pickTrack("page"),
		},
	};
}

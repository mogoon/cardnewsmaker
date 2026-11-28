import type { EditorCore } from "@/core";
import {
	AddTrackCommand,
	BatchCommand,
	DeleteElementsCommand,
	InsertElementCommand,
	type Command,
} from "@/commands";
import { AddMediaAssetCommand, RemoveMediaAssetCommand } from "@/commands/media";
import { UpdateProjectSettingsCommand } from "@/commands/project";
import { processMediaAssets } from "@/media/processing";
import { buildElementFromMedia } from "@/timeline/element-utils";
import { addMediaTime, mediaTimeFromSeconds } from "@/wasm";
import { renderSlideBackground } from "./background";
import { buildSlideTexts, prepareDeckLayout } from "./layout";
import { findPlacedCards, type CardPlacement, type CardTrackRole } from "./placement";
import type { CardDeckStyle, CardSlide } from "./types";

export async function insertCardDeck({
	editor,
	slides,
	style,
	previous,
	mode,
	onProgress,
}: {
	editor: EditorCore;
	slides: CardSlide[];
	style: CardDeckStyle;
	/** the project's last placement, if any */
	previous: CardPlacement | undefined;
	/** replace the previously placed cards, or add a new deck at the end */
	mode: "replace" | "append";
	onProgress?: (message: string) => void;
}): Promise<CardPlacement> {
	const project = editor.project.getActive();
	if (!project) throw new Error("열린 프로젝트가 없습니다.");
	if (slides.length === 0) throw new Error("슬라이드가 없습니다.");

	const scene = editor.scenes.getActiveScene();
	const placed =
		mode === "replace" ? findPlacedCards({ editor, placement: previous }) : null;
	const replacing = placed !== null && placed.elements.length > 0;

	const slideDuration = mediaTimeFromSeconds({ seconds: style.secondsPerSlide });
	const baseTime = replacing
		? placed.elements.reduce(
				(min, element) => (element.startTime < min ? element.startTime : min),
				placed.elements[0].startTime,
			)
		: editor.timeline.getTotalDuration();

	onProgress?.("폰트 불러오는 중...");
	const layout = await prepareDeckLayout({ style });
	const { width, height } = layout;

	const commands: Command[] = [];
	if (
		project.settings.canvasSize.width !== width ||
		project.settings.canvasSize.height !== height
	) {
		commands.push(
			new UpdateProjectSettingsCommand({
				canvasSize: { width, height },
				canvasSizeMode: "custom",
			}),
		);
	}

	if (replacing) {
		commands.push(
			new DeleteElementsCommand({
				elements: placed.elements.map(({ trackId, elementId }) => ({
					trackId,
					elementId,
				})),
			}),
			...placed.removableMediaIds.map(
				(assetId) =>
					new RemoveMediaAssetCommand({ projectId: project.metadata.id, assetId }),
			),
		);
	}

	// reuse the deck's text tracks when they still exist, so an update stays in place
	const resolveTrack = (role: CardTrackRole): string => {
		const existing = replacing ? placed.trackIds[role] : null;
		if (existing) return existing;
		const addTrack = new AddTrackCommand({ type: "text", index: 0 });
		commands.push(addTrack);
		return addTrack.getTrackId();
	};
	// each AddTrack goes to the top, so the last resolved ends up uppermost
	const trackIds: Record<CardTrackRole, string | null> = {
		body: resolveTrack("body"),
		title: resolveTrack("title"),
		badge: style.badge.trim() ? resolveTrack("badge") : null,
		page: style.showPageNumber ? resolveTrack("page") : null,
	};

	const newElementIds: string[] = [];
	const newMediaIds: string[] = [];
	const insert = (command: InsertElementCommand) => {
		newElementIds.push(command.getElementId());
		commands.push(command);
	};
	const mainTrackId = scene.tracks.main.id;

	for (const [index, slide] of slides.entries()) {
		onProgress?.(`카드 ${index + 1}/${slides.length} 배치 중...`);
		const startTime = addMediaTime({
			a: baseTime,
			b: mediaTimeFromSeconds({ seconds: style.secondsPerSlide * index }),
		});

		const file = await renderSlideBackground({
			slide,
			width,
			height,
			overlay: style.overlay,
			fileName: `card-${String(index + 1).padStart(2, "0")}.png`,
		});
		const [asset] = await processMediaAssets({ files: [file] });
		if (!asset) throw new Error("배경 이미지를 저장하지 못했습니다.");
		const addMedia = new AddMediaAssetCommand({
			projectId: project.metadata.id,
			asset,
		});
		commands.push(addMedia);
		newMediaIds.push(addMedia.getAssetId());
		insert(
			new InsertElementCommand({
				placement: { mode: "explicit", trackId: mainTrackId },
				element: buildElementFromMedia({
					mediaId: addMedia.getAssetId(),
					mediaType: "image",
					name: `카드 ${index + 1} 배경`,
					duration: slideDuration,
					startTime,
				}),
			}),
		);

		const texts = buildSlideTexts({
			layout,
			slide,
			index,
			total: slides.length,
			startTime,
			duration: slideDuration,
		});
		for (const role of ["title", "body", "badge", "page"] as const) {
			const element = texts[role];
			const trackId = trackIds[role];
			if (element && trackId) {
				insert(
					new InsertElementCommand({
						placement: { mode: "explicit", trackId },
						element,
					}),
				);
			}
		}
	}

	editor.command.execute({ command: new BatchCommand(commands) });

	// Remember this deck. When replacing, also keep the ids just deleted:
	// undoing this update restores them and they must still be recognised.
	const carried = replacing && previous ? previous : undefined;
	const roleIds = (role: CardTrackRole) =>
		unique([trackIds[role], ...(carried?.trackIds[role] ?? [])]);
	return {
		sceneId: scene.id,
		elementIds: [
			...newElementIds,
			...(replacing ? placed.elements.map((element) => element.elementId) : []),
		],
		mediaIds: [...newMediaIds, ...(replacing ? placed.removableMediaIds : [])],
		trackIds: {
			title: roleIds("title"),
			body: roleIds("body"),
			badge: roleIds("badge"),
			page: roleIds("page"),
		},
	};
}

function unique(values: Array<string | null>): string[] {
	return [...new Set(values.filter((value): value is string => value !== null))];
}

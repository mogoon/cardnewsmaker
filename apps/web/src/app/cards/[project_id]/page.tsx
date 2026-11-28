"use client";

import { useParams } from "next/navigation";
import { EditorProvider } from "@/components/providers/editor-provider";
import { CardScreen } from "@/cardnews/components/card-screen";

/** Card-first screen of a project; the video editor stays at /editor/[id]. */
export default function CardsPage() {
	const params = useParams();
	const projectId = params.project_id as string;

	return (
		<EditorProvider projectId={projectId} routeBase="/cards">
			<CardScreen />
		</EditorProvider>
	);
}

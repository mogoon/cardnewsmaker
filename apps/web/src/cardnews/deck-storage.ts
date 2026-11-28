import type { CardPlacement } from "./placement";
import type { CardDeckStyle, CardSlide } from "./types";

/** Everything the card news mode keeps for one OpenCut project. */
export interface CardDeck {
	projectId: string;
	slides: CardSlide[];
	style: CardDeckStyle;
	hashtags: string[];
	caption: string;
	placement?: CardPlacement;
	updatedAt: number;
}

const DB_NAME = "cardnews";
const DB_VERSION = 1;
const STORE = "decks";

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
	if (dbPromise) return dbPromise;
	dbPromise = new Promise((resolve, reject) => {
		const request = indexedDB.open(DB_NAME, DB_VERSION);
		request.onupgradeneeded = () => {
			const db = request.result;
			if (!db.objectStoreNames.contains(STORE)) {
				db.createObjectStore(STORE, { keyPath: "projectId" });
			}
		};
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => {
			dbPromise = null;
			reject(request.error);
		};
	});
	return dbPromise;
}

function run<T>({
	mode,
	fn,
}: {
	mode: IDBTransactionMode;
	fn: (store: IDBObjectStore) => IDBRequest<T>;
}): Promise<T> {
	return openDb().then(
		(db) =>
			new Promise<T>((resolve, reject) => {
				const tx = db.transaction(STORE, mode);
				const request = fn(tx.objectStore(STORE));
				tx.oncomplete = () => resolve(request.result);
				tx.onerror = () => reject(tx.error);
				tx.onabort = () => reject(tx.error);
			}),
	);
}

export async function loadDeck({
	projectId,
}: {
	projectId: string;
}): Promise<CardDeck | null> {
	const deck = await run<CardDeck | undefined>({
		mode: "readonly",
		fn: (store) => store.get(projectId),
	});
	return deck ?? null;
}

export async function saveDeck({ deck }: { deck: CardDeck }): Promise<void> {
	await run({ mode: "readwrite", fn: (store) => store.put(deck) });
}

export async function deleteDeck({ projectId }: { projectId: string }): Promise<void> {
	await run({ mode: "readwrite", fn: (store) => store.delete(projectId) });
}

/** Ids of projects that have a card deck, used to open them in the card screen. */
export async function listDeckProjectIds(): Promise<Set<string>> {
	try {
		const keys = await run<IDBValidKey[]>({
			mode: "readonly",
			fn: (store) => store.getAllKeys(),
		});
		return new Set(keys.map(String));
	} catch {
		return new Set();
	}
}

/** Called by the project manager so decks follow their project. */
export async function deleteDecks({ projectIds }: { projectIds: string[] }): Promise<void> {
	await Promise.all(
		projectIds.map((projectId) =>
			deleteDeck({ projectId }).catch((error) =>
				console.error("Failed to delete card deck:", error),
			),
		),
	);
}

/** Duplicated projects keep element and media ids, so the deck is copied as is. */
export async function copyDecks({
	pairs,
}: {
	pairs: Array<{ from: string; to: string }>;
}): Promise<void> {
	await Promise.all(
		pairs.map(async ({ from, to }) => {
			try {
				const deck = await loadDeck({ projectId: from });
				if (deck) await saveDeck({ deck: { ...deck, projectId: to, updatedAt: Date.now() } });
			} catch (error) {
				console.error("Failed to copy card deck:", error);
			}
		}),
	);
}

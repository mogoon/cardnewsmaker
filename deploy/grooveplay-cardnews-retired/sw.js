// Served at https://grooveplay.net/cardnews/sw.js after the old single-file
// CardNews Maker moved to https://cuepoint.cc (2026-11-28).
//
// The old app registered a cache-first service worker with scope /cardnews/,
// so returning visitors kept getting the cached app even after nginx started
// redirecting. Browsers re-fetch this script on their next visit; it then
// deletes only the old app's caches (other grooveplay.net apps share the
// origin), unregisters itself and sends open windows to the new address.

const NEW_HOME = "https://cuepoint.cc/projects";

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
	event.waitUntil(
		(async () => {
			const keys = await caches.keys();
			await Promise.all(
				keys.filter((key) => key.startsWith("cardnews-")).map((key) => caches.delete(key)),
			);
			await self.registration.unregister();
			const windows = await self.clients.matchAll({ type: "window" });
			await Promise.all(windows.map((client) => client.navigate(NEW_HOME).catch(() => null)));
		})(),
	);
});

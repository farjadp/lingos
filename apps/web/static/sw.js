/* Keeps this version of the app for use without a connection. The build fills in the four values.
 * It holds only the app's own files. It never answers for /api/ and never sees what the learner writes. */
const VERSION = "__VERSION__";
const MAIN = "__MAIN__";
const FILES = ["__FILES__"];
/** Built with LINGOS_URGENT=1: this version does not wait, and open pages load again. Text that is not saved is lost. */
const URGENT = "__URGENT__";
const CACHE = `lingos-${VERSION}`;

/** All files of one version, or nothing. A host can be in the middle of an update, or answer with a page for a missing file. */
async function save() {
  const cache = await caches.open(CACHE);
  try {
    await Promise.all(FILES.map(async (file) => {
      const res = await fetch(new Request(file, { cache: "reload" }));
      const page = (res.headers.get("content-type") ?? "").includes("text/html");
      if (!res.ok || res.redirected || page !== (file === "/")) throw new Error(`${file} is not ready.`);
      if (page && !(await res.clone().text()).includes(MAIN)) throw new Error("The page is from another version.");
      await cache.put(file, res);
    }));
  } catch (e) {
    await caches.delete(CACHE);
    throw e;
  }
}
/** Take the place of the old version now. Chrome loses this request when it stops the old worker at the same moment: the new
 * version then waits, and the next opening hangs. So it asks again. */
function takePlace(again, may) {
  for (const ms of again) setTimeout(async () => self.registration.waiting && (await may()) && self.skipWaiting(), ms);
  return self.skipWaiting();
}
self.addEventListener("install", (e) => e.waitUntil(save().then(() => URGENT && takePlace([500, 1500, 4000, 10_000], () => true))));

self.addEventListener("activate", (e) => e.waitUntil((async () => {
  const old = (await caches.keys()).filter((k) => k.startsWith("lingos-") && k !== CACHE);
  await Promise.all(old.map((k) => caches.delete(k)));
  await self.clients.claim();
  // Done here and not in the page, because the old page may not run at all. Not awaited: the new page waits for this to end.
  if (URGENT && old.length)
    for (const w of await self.clients.matchAll({ type: "window" })) w.navigate(w.url.split("#")[0]).catch(() => {});
})()));

self.addEventListener("message", (e) => {
  // A page of the first static build sends only the words. It waits for four seconds after the answer, so two are safe.
  const until = e.data === "use-now" ? Date.now() + 2000 : e.data?.do === "use-now" ? e.data.until : 0;
  if (!until) return;
  // Another window may hold an answer that is not saved, and the data has one version at a time.
  // After `until` the page goes on with the old version, and the learner may be writing in it.
  const may = async () => (await self.clients.matchAll({ type: "window", includeUncontrolled: true })).length <= 1 && Date.now() < until;
  e.waitUntil((async () => {
    const yes = await may();
    e.ports[0]?.postMessage(yes ? "yes" : "no");
    if (yes) await takePlace([500, 1500, 3000], may);
  })());
});

self.addEventListener("fetch", (e) => {
  const { request } = e;
  const { origin, pathname } = new URL(request.url);
  if (request.method !== "GET" || origin !== self.location.origin || /^\/api(\/|$)/.test(pathname)) return;
  const wanted = request.mode === "navigate" && !/\.(?!html$)\w+$/.test(pathname) ? "/" : pathname;
  e.respondWith((async () => (await (await caches.open(CACHE)).match(wanted, { ignoreVary: true })) ?? fetch(request))());
});

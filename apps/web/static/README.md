# The learner app as plain files

The same learner screens as the server version, without Next.js, a database or the admin panel. It works offline after the first visit and can be installed from the browser (on a Mac: Safari, File, Add to Dock).

- `npm run build` in the root (the same as `npm run build:static -w apps/web`) writes `apps/web/build/out`, or the folder in `LINGOS_STATIC_OUT`. That folder must be empty or hold an earlier build.
- `npm run e2e:static -w apps/web` tests it in a browser. Build first.
- Host it at the root of an https address. `_headers` is for hosts that read it, such as Cloudflare. The content policy is also in the page itself.
- Do not add a long cache rule for any file, `/assets/` too. Hosts put it on a "not found" as well, and a browser that asks during an update would remember that.
- For an unknown address the host should send `404.html` with status 404 (on Cloudflare: `"not_found_handling": "404-page"`).
- The host must read `_headers` before sync is used on it. The rule that no other site may show the app in a frame exists only there. Check the real host with `node apps/web/e2e/static.mjs --base=https://the-address`.

## Sync

`/settings/sync` connects the learner's own devices through the server in `apps/server`. Only this build has it: `sync-here.ts` switches it on, and the app with its own server and admin shows a note in its place.

- The content policy lets the app talk only to the address it was opened from. So the server and these files share one address, and the screen never asks for another.
- Nothing is sent before the learner connects. Then it syncs when the app opens, about 30 seconds after the last change, when the window comes back, when the connection returns, and by button.
- The key and the token are in an IndexedDB database of their own (`lingos-sync`), never in a backup.
- `npm run e2e:sync -w apps/web` tests two browser profiles with the real server on this computer. Build first.

## Content

Export the content in the admin panel, then run `node apps/web/static/content.mjs <exported file>`. It writes the published items to `static/content.json`, and the build puts them at `/api/content`, where the phone app reads them too. A file with a wrong shape stops the build and an earlier build stays. Without that file, the build uses the starter content of `packages/core`. Git ignores the file, because this repository is public.

Before you move from the server to the static app, build it with your own `content.json`. If not, ready-made items that you have not used yet disappear, and come back only when the server is used again.

## What is different here

`nav.tsx`, `ai.ts`, `sync-here.ts`, `OwnKey.tsx` and `AboutLinks.tsx` take the place of files with the same job in `src`. Keep their exports equal. AI requests go from the browser straight to the service of the learner's own key, after a question that names the service.

An ordinary new version never reloads an open page (an urgent one does, see Emergency). It starts when the app is opened again, or when the learner presses the button. Learner data stays in IndexedDB and is not part of a version.

## Emergency

When a published version is dangerous, or does not start:

1. Repair it, then build with `LINGOS_URGENT=1 npm run build` and publish. The build gets a new version number, also when nothing else changed. A device takes this version as soon as it looks for one: when the app is opened, or when a window that was open for an hour is shown again. It does not wait for other windows, and open pages load again. **Text that is not saved is lost**, so do not use it for ordinary versions.
2. On every device, close all LingOS windows and open the app once with a connection.
3. If the bad version could read the AI key, delete that key at the AI service, make a new one and enter it in settings.
4. If sync is in use, restart it with a new key after every device has the repaired version.

Keep building with `LINGOS_URGENT=1` until every device has a repaired version. A device that missed the urgent one gets only the newest.

Never send `Clear-Site-Data` with `"storage"` or `"*"`. It deletes the learner's data on that device, and that is often the only copy.

An ordinary version also replaces one that fails before its first screen: the page says so, and the next opening starts the new version if no other window is open. Nothing is lost, because such a page never had a field to write in.

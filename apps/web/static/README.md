# The learner app as plain files

The same learner screens as the server version, without Next.js, a database or the admin panel. It works offline after the first visit and can be installed from the browser (on a Mac: Safari, File, Add to Dock).

- `npm run build:static -w apps/web` writes `apps/web/build/out`.
- `npm run e2e:static -w apps/web` tests it in a browser. Build first.
- Host it at the root of an https address. `_headers` is for hosts that read it, such as Cloudflare. The content policy is also in the page itself.
- Do not cache `sw.js` or the pages for long on the host, or a new version comes late.

## Content

Export the content in the admin panel, then run `node apps/web/static/content.mjs <exported file>`. It writes the published items to `static/content.json`, and the build puts them at `/api/content`, where the phone app reads them too. Without that file, the build uses the starter content of `packages/core`. Only commit content that may be public.

## What is different here

`nav.tsx`, `ai.ts`, `OwnKey.tsx` and `AboutLinks.tsx` take the place of files with the same job in `src`. Keep their exports equal. AI requests go from the browser straight to the service of the learner's own key, after a question that names the service.

A new version never reloads an open page. It starts when the app is opened again, or when the learner presses the button. Learner data stays in IndexedDB and is not part of a version.

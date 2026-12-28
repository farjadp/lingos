# LingOS website

The public site: a Persian home page with one exercise, and a 404 page. `npm run build` saves it as plain files in `out`. Privacy and support are written in `apps/web` and added by `npm run assemble`, so their text exists once.

## Preview

From the root. The address becomes public on the support page.

```bash
LINGOS_CONTACT_EMAIL=test@example.com npm run site
```

```bash
npm run preview -w apps/site
```

Open http://localhost:4190. While you edit, `npm run dev -w apps/site` shows the home page at http://localhost:3001, without privacy and support.

## Settings

Read when the site is built. See `.env.example`.

| Name | Empty | Set |
|---|---|---|
| `SITE_URL` | Search engines are asked to stay away | Address in the sitemap, shared links and canonical tags |
| `LINGOS_CONTACT_EMAIL` | `npm run site` stops | Shown on privacy and support |
| `LINGOS_WEB_APP_URL` | "Not released yet" | Every main button opens the web app, and the status changes |

Search engines may list the site only when both the domain and the contact address are set. Put them in the environment for `npm run site`: `apps/site/.env.local` does not reach the privacy and support pages.

## Rules

- What the visitor writes stays in the page. The layout blocks all connections with a content policy, and the browser test watches for requests and storage. Do not add analytics, forms or `next/link`, which makes requests.
- Say only what is true today. Every button and status line follows `LINGOS_WEB_APP_URL`.
- The question, hint, sample, card and words come from `packages/core/src/default-content.ts`. The build stops if one is removed.
- `public/og.png` holds the headline as a picture. After changing the headline, run `node scripts/og.mjs` in `apps/site`.

## Browser test

It builds the site twice, before and after the release, and leaves the "before" version in `out`.

```bash
npm run build && LINGOS_CONTACT_EMAIL=test@example.com npm run pages
```

```bash
npm run e2e -w apps/site
```

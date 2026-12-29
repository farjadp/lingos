# LingOS website

The public site: a Persian home page with one exercise, and a 404 page. `npm run build -w apps/site` saves it as plain files in `out`. Privacy and support are written in `apps/web` and added by `npm run assemble`, so their text exists once.

LingOS is a personal, free project, and the site says so. No domain of its own is planned: it works at any static address, also under a path such as `https://example.github.io/lingos`.

## Preview

From the root. The contact address becomes public on the support page.

```bash
LINGOS_CONTACT_EMAIL=test@example.com npm run site
```

```bash
npm run preview -w apps/site
```

Open the address it prints. While you edit, `npm run dev -w apps/site` shows the home page at http://localhost:3001, without privacy and support.

## Settings

Read when the site is built. See `.env.example`.

| Name | Empty | Set |
|---|---|---|
| `SITE_URL` | The site works only at the root of an address, and shared links have no picture | Its path goes before every link, and the address into the sitemap and canonical tags |
| `SITE_LISTED` | Search engines are asked to stay away | `true` lets them in |
| `LINGOS_CONTACT_EMAIL` | `npm run site` stops | Shown on privacy and support |
| `LINGOS_WEB_APP_URL` | "Not released yet" | Every main button opens the web app, and the status changes |
| `ASHAVID_URL` | The name AshaVid is plain text | It is a link |
| `SITE_FONT` | Kalameh when its files are in `private-font`, otherwise Rubik | `rubik` always uses Rubik |
| `KALAMEH_LICENCE` | A public build with Kalameh stops | The licence code goes where the licence asks for it |

Search engines may list the site only when `SITE_LISTED` is `true` and both the address and the contact are set. `robots.txt` and `sitemap.xml` are read from the root of a domain, so under a path the `noindex` tag does the work and the sitemap has to be handed in by hand. Put them in the environment for `npm run site`: `apps/site/.env.local` does not reach the privacy and support pages.

## Font

The site has two versions. A copy of this repository gets Rubik, which is free. On a computer that has the bought font Kalameh in `private-font`, the site uses that. [private-font/README.md](private-font/README.md) says which files and what its licence asks for. Each font has its own sizes, weights and line heights at the top of `src/app/globals.css`, so check a change to the type in both.

## Rules

- What the visitor writes stays in the page. The layout blocks all connections with a content policy, and the browser test watches for requests and storage. Do not add analytics, forms or `next/link`, which makes requests.
- A link inside the site starts with `config.basePath`.
- Say only what is true today, with no promise of sync, accounts or other apps. Every button and status line follows `LINGOS_WEB_APP_URL`.
- The question, hint, sample, card and words come from `packages/core/src/default-content.ts`. The build stops if one is removed.
- `public/og.png` holds the headline as a picture. After changing the headline, run `node scripts/og.mjs` in `apps/site`. It is always drawn with Rubik, because the picture is stored in Git.

## Browser test

It builds the site before and after the release, at the root and under a path, and leaves the unreleased version for the root in `out`, with Rubik. When Kalameh is in `private-font`, it checks that version first.

```bash
npm run build:server && LINGOS_CONTACT_EMAIL=test@example.com npm run pages
```

```bash
npm run e2e -w apps/site
```

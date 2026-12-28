# Kalameh

The website is designed with Kalameh, a font bought from fontiran.com. Its licence does not allow passing the files on, and this repository is public. So Git ignores everything in this folder except this note. Without the files the site uses Rubik, which is free, with its own sizes and line heights.

Put these seven files here, all or none:

| File | Where it is in the package |
|---|---|
| `KalamehWeb-Regular.woff2`, `KalamehWeb-Medium.woff2`, `KalamehWeb-SemiBold.woff2`, `KalamehWeb-Bold.woff2`, `KalamehWeb-ExtraBold.woff2`, `KalamehWeb-Black.woff2` | `01- Standard Fonts/WebFonts/fonts/woff2` |
| `FontLicense.txt` | The top folder |

Do not convert, trim, rename or edit them. The licence forbids changes.

## Before publishing with Kalameh

1. Issue a licence for this site in the buyer's panel at fontiran.com. It is free for a project that earns nothing, but it is required.
2. Set `KALAMEH_LICENCE` to its code of 6 characters, in `.env.local` or in the environment. Git ignores `.env.local`. Never write the code in a file that Git keeps.
3. Run `npm run site`. It writes the code where the licence asks for it: before the font in the page's CSS, and in a copy of `FontLicense.txt` beside the published fonts.

A build with `SITE_URL`, `SITE_LISTED` or `LINGOS_WEB_APP_URL` stops when these files are here and the code is not. Any build with Kalameh stops when `FontLicense.txt` or the notice at its top is missing. To publish with the free font, set `SITE_FONT=rubik`. A build with none of these settings is a preview for this computer. Nothing stops you from uploading it, so do not.

## What the test catches

`src/font/private.test.ts` runs with `npm test`. It looks at what Git has, what is staged and new files, for the likely accidents:

- a font file, also under another name, and a zip or gzip file with a font in it that still has a font's name
- a licence code written next to `KALAMEH_LICENCE`, or in brackets after the word "licence", and the code in `apps/site/.env.local`, anywhere
- on a computer with `FontLicense.txt`, a line of its text

It does not find a font in another kind of archive, in a picture or as text, and it does not read older commits. Look at `git status` before you commit.

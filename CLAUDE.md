# LingOS

Personal English practice for a Persian speaker, built around real work moments. Admin, web and mobile.

A personal project: nothing is sold. One server has one owner, who sets it up. There are no learner accounts, so do not add sign-up, email or sign-in for learners. Admin stays on the owner's own computer or home network: never build for, or describe, an admin panel on the internet.

- `apps/web`: Next.js. Learner app, `/admin`, `/api`. Read `apps/web/AGENTS.md` first: this Next.js version differs from older ones.
- `apps/mobile`: Expo app for iOS and Android.
- `apps/site`: the public website, saved as plain files. Read `apps/site/README.md` first.
- `packages/core`: shared types, content schemas, FSRS scheduler, sync, backup format, AI contracts.

## Commands

- `npm run dev`, `npm run build:server`, `npm start`: web and admin
- `npm run build`: the learner app as plain files, in `apps/web/build/out`
- `docker compose up -d --build`: the same server with PostgreSQL
- `npm run mobile`: Expo
- `npm run lint`, `npm run typecheck`, `npm test`
- `npm run e2e -w apps/web`: browser test. Run `npm run build:server` first.
- `npm run bundle -w apps/mobile`, then `npm run e2e -w apps/mobile`: mobile screens in a browser, against the real server. Not a phone test.
- `npm run site`: the website with privacy and support, in `apps/site/out`. Needs `LINGOS_CONTACT_EMAIL`. Then `npm run preview -w apps/site` shows it. While editing: `npm run dev -w apps/site`.
- `npm run e2e -w apps/site`: browser test of the website. Run `npm run build:server` and `npm run pages` first.
- `npm run pages`: privacy and support as plain files for a public host. Run `npm run build:server` first. Steps in `store/ios/README.md`.
- `npm run admin:password`: set the admin password

## Rules

1. Learner answers, reviews and chats stay on the device. The server stores content, settings, history of content changes and AI usage counts, never learner text.
2. Text, sound or photos leave the device only after the learner presses a button that says so.
3. On the server, API keys come from environment variables or from `/admin/ai`. Keys typed there are stored encrypted (`apps/web/src/server/keys.ts`), and the secret stays in the environment. Never send a saved key to the client, and never put one in a log, an export or this repository. On the phone, the learner enters their own key: it stays in secure storage (`savedAi` in `apps/mobile/src/lib/device.ts`) and goes only to its own service.
4. The first answer to an exercise is never overwritten. AI never shows before it and never scores for the learner.
5. Every admin page, action and route calls `requireAdmin()` itself.
6. Never edit a shipped migration. Add a new one. Run server tests on the local database and, with `TEST_DATABASE_URL`, on real PostgreSQL.
7. Logic used by both web and mobile goes in `packages/core`, with a test.
8. This repository is public. No personal data, client names, private links or keys.

## Voice and look

- Persian UI, right to left, "تو", short verbs. No empty praise, no guilt for missed days. Errors are about the sentence, not the person.
- English text sets its own direction (`En` component).
- Red `#FC2A00` only for the mark and active recording. Buttons use `#BD2300`. Ink `#080808`, paper `#F6F5F2`. 8px spacing.
- Every list is short: 20 rows, search, filters, then "more". The home screen says what to do today and shows the next seven days. A thousand items must not make a longer day.
- Icons come from Lucide only. Charts use one green ramp (`#7DB894`, `#46895F`, `#1D5B34`), each with its numbers in text.
- Movement is short and is off when the device asks for less motion.
- Every field for words has a microphone, except spelling practice, addresses and keys. The learner sees the text before anything is sent.
- Card text is plain text with marks (`**b**`, `~~i~~`, `__u__`, `==h==`, and `%x%` signs for colours, superscript and subscript), and lists are lines that start with `• ` or `1. `. `packages/core/src/cardtext.ts` reads it. Show it with `Rich`, search it with `plainText`, speak it with `spoken`, never store HTML.
- Web and mobile use one editor, `packages/core/src/richbox.ts`. On the phone it runs in a web view (`apps/mobile/src/richdom.tsx`). The learner never sees the marks.
- Pictures and sounds of a card are rows in `media`. A sound has `kind: "audio"`. A change to stored data raises the backup version, and older backups must still open.
- Study screens are light, conversation screens are dark.

## Plan

The plan, tasks and change log are in the owner's Notion workspace, not here. When Notion is connected: read the LingOS tasks and change log before starting, move the task you work on, and log anything added or dropped. Use the `notion-keeper` agent for this.

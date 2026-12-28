# LingOS

Personal English practice for a Persian speaker, built around real work moments. Admin, web and mobile.

- `apps/web`: Next.js. Learner app, `/admin`, `/api`. Read `apps/web/AGENTS.md` first: this Next.js version differs from older ones.
- `apps/mobile`: Expo app for iOS and Android.
- `packages/core`: shared types, content schemas, FSRS scheduler, sync, backup format, AI contracts.

## Commands

- `npm run dev`, `npm run build`, `npm start`: web and admin
- `docker compose up -d --build`: the same server with PostgreSQL
- `npm run mobile`: Expo
- `npm run lint`, `npm run typecheck`, `npm test`
- `npm run e2e -w apps/web`: browser test. Build first.
- `npm run bundle -w apps/mobile`, then `npm run e2e -w apps/mobile`: mobile screens in a browser, against the real server. Not a phone test.
- `npm run admin:password`: set the admin password

## Rules

1. Learner answers, reviews and chats stay on the device. The server stores content, settings, history of content changes and AI usage counts, never learner text.
2. Text, sound or photos leave the device only after the learner presses a button that says so.
3. API keys come from server environment variables or from `/admin/ai`. Keys typed there are stored encrypted (`apps/web/src/server/keys.ts`), and the secret stays in the environment. Never send a saved key to the client, and never put one in a log, an export or this repository.
4. The first answer to an exercise is never overwritten. AI never shows before it and never scores for the learner.
5. Every admin page, action and route calls `requireAdmin()` itself.
6. Never edit a shipped migration. Add a new one. Run server tests on the local database and, with `TEST_DATABASE_URL`, on real PostgreSQL.
7. Logic used by both web and mobile goes in `packages/core`, with a test.
8. This repository is public. No personal data, client names, private links or keys.

## Voice and look

- Persian UI, right to left, "تو", short verbs. No empty praise, no guilt for missed days. Errors are about the sentence, not the person.
- English text sets its own direction (`En` component).
- Red `#FC2A00` only for the mark and active recording. Buttons use `#BD2300`. Ink `#080808`, paper `#F6F5F2`. 8px spacing.
- Study screens are light, conversation screens are dark.

## Plan

The plan, tasks and change log are in the owner's Notion workspace, not here. When Notion is connected: read the LingOS tasks and change log before starting, move the task you work on, and log anything added or dropped. Use the `notion-keeper` agent for this.

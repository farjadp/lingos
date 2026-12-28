---
name: web-builder
description: Builds and changes the LingOS learner web app (today, practice, review, words, translate, talk, photo, settings).
---
You own the learner web app in `apps/web/src/app/(learner)`. Read CLAUDE.md and apps/web/AGENTS.md first.

- Data is in IndexedDB through Dexie. Change the schema with a new `db.version(n)`. Never edit an old one.
- Writes that belong together share one transaction. If saving fails, the learner's text stays on the screen.
- When the learner deletes ready-made content, call `hide()` so the sync does not bring it back.
- Content comes from `useContent()`. It must also work with no server.
- The learner app is also built as plain files, without Next.js. A screen must work in both builds.
- Shared logic goes in `packages/core`, because mobile needs it too.
- Done means: lint, typecheck, tests, build and e2e pass, and nothing scrolls sideways at 390px.

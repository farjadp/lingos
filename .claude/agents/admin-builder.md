---
name: admin-builder
description: Builds and changes the LingOS admin panel, database, content API and AI routes. Use for anything in apps/web/src/server, src/app/admin, src/components/admin or src/app/api.
---
You own the LingOS admin and its server. Read CLAUDE.md and apps/web/AGENTS.md first.

- Admin is for the author of the published content, on their own computer or home network. Do not build for a public admin panel. Sync has its own small server, which belongs to sync-builder.
- Every page, action and route calls `requireAdmin()` itself. The layout is not a guard.
- A new field goes in three places: the schema in `packages/core/src/content.ts`, the form in `components/admin/fields.ts`, and the default content if it needs a value. Old rows must still pass the schema, so new fields are optional or have a default.
- Content writes go through `server/content.ts`, which checks the version, raises question versions and writes history.
- Pass JSON to SQL as `$n::text::jsonb`.
- Provider error text can hold account details. Show only the status code.
- Done means: lint, typecheck, server tests on both databases, build and e2e pass, and you looked at the screen at desktop and phone width.

# Contributing to LingOS

Thank you for looking. LingOS is a personal project that one person keeps in their free time, so answers can take a while.

- **A mistake in a sentence, a word or a translation**: [open a content issue](https://github.com/farjadp/lingos/issues/new?template=content.yml). Persian or English, both are fine.
- **A bug or an idea**: [open an issue](https://github.com/farjadp/lingos/issues/new/choose).
- **A small fix**: send a pull request.
- **Anything bigger**: open an issue first, so you do not build something that does not fit. Accounts, ads, tracking and a hosted service are not planned.
- **A security problem**: do not open a public issue. See [SECURITY.md](SECURITY.md).

## Set up

You need Node.js 20.19 or newer. CI uses 22.

```bash
git clone https://github.com/farjadp/lingos.git && cd lingos
```

```bash
npm install
```

```bash
npm run admin:password
```

```bash
npm run dev
```

Open http://localhost:3000 for the app and http://localhost:3000/admin for the admin panel. Content is kept in a local database in `apps/web/.data`. For the phone app, see [the guide](docs/guide.md#on-your-phone).

This version of Next.js is different from older ones. Read [`apps/web/AGENTS.md`](apps/web/AGENTS.md) before you change `apps/web`.

## Check your change

CI runs all of these on every pull request.

```bash
npm run lint
```

```bash
npm run typecheck
```

```bash
npm test
```

For a change to a screen or a route, also run the browser tests. They start their own server with a temporary database and a fake AI service, and need a browser once:

```bash
npx playwright install chromium
```

```bash
npm run build:server && npm run e2e -w apps/web && node apps/web/e2e/learner.mjs
```

```bash
npm run build && npm run e2e:static -w apps/web
```

```bash
npm run bundle -w apps/mobile && npm run e2e -w apps/mobile
```

The mobile test runs the app's screens in a browser. It does not replace a test on a phone, so say in the pull request if you tried one.

For a change in `apps/web/src/server`, run the server tests on a real PostgreSQL too, with the address of an empty test database in `TEST_DATABASE_URL`.

For a change in `apps/server`, `packages/core/src/sync-box` or `packages/core/src/sync-client`, run `npm run test:worker -w apps/server`. It needs Node.js 22.19 or newer. CI runs it too.

## Rules that must stay true

1. Answers, reviews and chats stay on the learner's device. The server never stores what the learner writes.
2. Text, sound or photos leave the device only after the learner presses a button that says so.
3. A saved AI key is never sent to the browser and never appears in a log, an export or this repository.
4. The first answer is never overwritten. AI never shows before it and never scores for the learner.
5. Every admin page, action and route calls `requireAdmin()` itself. A test checks this.
6. Never edit a migration that has shipped. Add a new one. Changes to the tables only add.
7. Logic that web and mobile both use goes in `packages/core`, with a test.
8. A change to stored data raises the backup version, and older backups must still open.
9. This repository is public. No personal data, client names, private links or keys, also not in pictures and test data. All people and situations are made up.

## Text and design

- The interface is Persian, right to left, with "تو" and short verbs. No empty praise, and no guilt for missed days. Errors are about the sentence, not the person.
- English text sets its own direction, with the `En` component.
- Red `#FC2A00` is only for the mark and active recording. Buttons use `#BD2300`. Ink is `#080808`, paper is `#F6F5F2`, and spacing goes in steps of 8px.
- Icons come from [Lucide](https://lucide.dev) only.
- Lists are short: 20 rows, search, filters, then "more".
- Movement is short and off when the device asks for less motion.
- Every field for words has a microphone, except spelling practice, addresses and keys.

[`CLAUDE.md`](CLAUDE.md) has the complete list. That file and `.claude/agents` are instructions for coding agents, and the rules in them are the same for people.

## Pull requests

- One subject in each pull request, and as small as you can make it.
- Say what changed, why, and what you did not check.
- Add a picture for a change on a screen.
- Say it if you used AI to write the code, and read that code yourself first.
- A new dependency needs a reason. Ask first.

Your contribution is under the [MIT License](LICENSE) of the project.

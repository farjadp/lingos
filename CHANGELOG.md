# Changelog

There are no releases yet. This list follows the merged pull requests on `main`, newest first.

## Unreleased

### 28 December 2026

**Added**

- Self-hosting guide, a health check at `/api/health`, and scripts for backup, restore, update and going back to the last version ([#9](https://github.com/farjadp/lingos/pull/9)).
- A Persian home page with one working exercise, in `apps/site`. It is not published ([#4](https://github.com/farjadp/lingos/pull/4)).
- The MIT License ([#10](https://github.com/farjadp/lingos/pull/10)). It does not cover the LingOS name, logo and app icon ([#15](https://github.com/farjadp/lingos/pull/15)).
- Your own OpenAI, Gemini or Claude key on the phone, kept in secure storage. The app asks for permission before the first request to each service ([#2](https://github.com/farjadp/lingos/pull/2)).
- One card editor for web and mobile, with colours, lists, pictures, sound files and recording ([#2](https://github.com/farjadp/lingos/pull/2)).
- Privacy and support pages in Persian and English, and the text for the App Store ([#2](https://github.com/farjadp/lingos/pull/2)).
- A pack of 200 work words and 20 situations to import ([#1](https://github.com/farjadp/lingos/pull/1)).

**Changed**

- `npm run build` now makes the learner app as plain files. The server and admin panel without Docker: `npm run build:server`, then `npm start`. Docker is as before.
- Admin sign-in: wrong guesses by other people no longer lock out a browser that has signed in before. After the update, sign out and in once ([#8](https://github.com/farjadp/lingos/pull/8)).

**Fixed**

- Mobile: the app brings its newer ready-made content after an update, reviews work after the phone's clock is corrected back, and restoring a backup keeps the content of the owner's server ([#14](https://github.com/farjadp/lingos/pull/14)).

### Before the first pull request

- The web app, the admin panel and its content API, and the mobile app, with shared rules in `packages/core`.
- AI keys that can be entered in the admin panel and are stored encrypted.
- A short plan for today, a view of the next seven days, charts and voice input.
- Docker Compose with PostgreSQL.

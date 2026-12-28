# App Privacy

Apple counts data as "collected" when it leaves the phone and is kept longer than needed to answer the request. [Definitions](https://developer.apple.com/app-store/app-privacy-details/)

**Do you or your partners collect data from this app? Yes.**

"No" would be hard to defend: AI companies may keep requests for some time.

| Type | Collected | Purpose | Linked to the user | Tracking | Why |
|---|---|---|---|---|---|
| Photos or Videos | Yes | App Functionality | Yes | No | The photo task sends one small photo to the AI company |
| Audio Data | Yes | App Functionality | Yes | No | Speech to text sends the recording to the AI company |
| Other User Content | Yes | App Functionality | Yes | No | Text of translation, chat, coach and feedback |

**Linked: Yes**, because requests use the learner's own key, so the company can match them to that person's account. LingOS itself receives nothing.

Everything else: **not collected**. No name, email, phone, location, contacts, purchases, browsing history, advertising data, crash or performance data.

## What each company keeps

The learner chooses the company. The table is the widest case and stays true for all three.

- OpenAI: requests can stay up to 30 days in abuse logs. Speech to text is not kept. [Source](https://developers.openai.com/api/docs/guides/your-data)
- Google Gemini: paid plans log for a limited time. **Free plans use the text to improve products, and people may read it.** The privacy policy says so. [Source](https://ai.google.dev/gemini-api/terms)
- Anthropic: deleted within 30 days. [Source](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data)

## A personal server

Someone who runs their own LingOS server can connect the app to it. That server keeps one row per AI request, with a code made from the IP address (`clientMark` in `apps/web/src/server/auth-core.ts`, table `ai_usage`). It belongs to the learner, so it is not in the table above. **If LingOS ever offers a server to everyone, add Product Interaction and User ID, linked: Yes.**

## What proves it

| Fact | File |
|---|---|
| With a key of their own, the phone calls only the chosen AI company | `packages/core/src/provider.ts`, tested in `provider.test.ts` and `apps/mobile/e2e/run.mjs` |
| With a personal server, it calls `/api/content` and `/api/ai/*` there | `apps/mobile/src/lib/app.tsx`, `packages/core/src/ai.ts` |
| What each request holds | `AI_TASKS` in `packages/core/src/ai.ts` |
| Permission is asked once for each company, and "no" sends nothing of the learner's | `useConsent` and `useAi` in `apps/mobile/src/lib/app.tsx`; for the microphone, before recording: `apps/mobile/src/mic.tsx` |
| With a personal server, the phone first asks that server which company it uses. That request holds the access key and no learner data | `aiServiceFor` in `packages/core/src/ai.ts` |
| That server refuses if the company changed | `runAi` in `apps/web/src/server/ai.ts`, tested in `apps/web/src/server/server.test.ts` |
| Permission can be withdrawn | `apps/mobile/src/app/settings.tsx` |
| That server stores counts, not text | table `ai_usage` in `apps/web/src/server/migrations.ts`, tested in `apps/web/src/server/server.test.ts` |
| Location is not sent with a photo | the photo is made again as a new JPEG in `apps/mobile/src/lib/device.ts` |
| No advertising, analytics or crash tools | `apps/mobile/package.json` |

The public policy at `/privacy` says the same. If one changes, change both.

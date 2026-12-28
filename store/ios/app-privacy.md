# App Privacy

Apple counts data as "collected" when it leaves the phone and is kept longer than needed to answer the request. [Definitions](https://developer.apple.com/app-store/app-privacy-details/)

**Do you or your partners collect data from this app? Yes.**

"No" would be false. AI companies may keep requests, and the server keeps a row for every AI request.

| Type | Collected | Purpose | Linked to the user | Tracking | Why |
|---|---|---|---|---|---|
| Photos or Videos | Yes | App Functionality | No | No | The photo task sends one small photo to the AI company |
| Audio Data | Yes | App Functionality | No | No | Speech to text sends the recording to the AI company |
| Other User Content | Yes | App Functionality | No | No | Text of translation, chat, coach and feedback |
| Product Interaction | Yes | App Functionality | See below | No | One row per AI request: time, task, model, success, size |
| Device ID or User ID | See below | App Functionality | See below | No | A code made from the IP address is kept with that row |

Everything else: **not collected**. No name, email, phone, location, contacts, purchases, browsing history, advertising data, crash or performance data.

## Two answers the owner must settle

1. **The code made from the IP address.** `clientMark` in `apps/web/src/server/auth-core.ts` makes it without a secret, and rows in `ai_usage` are never deleted (`apps/web/src/server/ai.ts`). It can be matched to a known address. Until that changes, the careful answer is: Product Interaction and User ID, **linked: Yes**. If the server used a secret and deleted old rows, "not linked" would be easier to defend.
2. **Which AI company, and which plan.** The table is the widest case and stays true for all three.
   - OpenAI: requests can stay up to 30 days in abuse logs. Speech to text is not kept. [Source](https://developers.openai.com/api/docs/guides/your-data)
   - Google Gemini: paid plans log for a limited time. **Free plans use the text to improve products, and people may read it**, so do not use a free plan for a public app. [Source](https://ai.google.dev/gemini-api/terms)
   - Anthropic: deleted within 30 days. [Source](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data)

## What proves it

| Fact | File |
|---|---|
| The phone calls only the learner's server: `/api/content` and `/api/ai/*` | `apps/mobile/src/lib/app.tsx`, `packages/core/src/ai.ts` |
| What each request holds | `AI_TASKS` in `packages/core/src/ai.ts` |
| Permission is asked once for each company, and "no" sends nothing of the learner's | `useConsent` and `useAi` in `apps/mobile/src/lib/app.tsx`; for the microphone, before recording: `apps/mobile/src/mic.tsx` |
| Before the question, the phone asks the server which company it uses. That request holds the access key and no learner data | `aiServiceFor` in `packages/core/src/ai.ts` |
| The server refuses if the company changed | `runAi` in `apps/web/src/server/ai.ts`, tested in `apps/web/src/server/server.test.ts` |
| Permission can be withdrawn | `apps/mobile/src/app/settings.tsx` |
| The server stores counts, not text | table `ai_usage` in `apps/web/src/server/migrations.ts`, tested in `apps/web/src/server/server.test.ts` |
| Location is not sent with a photo | the photo is made again as a new JPEG in `apps/mobile/src/lib/device.ts` |
| No advertising, analytics or crash tools | `apps/mobile/package.json` |

The public policy at `/privacy` says the same. If one changes, change both.

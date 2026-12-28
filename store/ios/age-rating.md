# Age rating

[Steps](https://developer.apple.com/help/app-store-connect/manage-app-information/set-an-app-age-rating/), [definitions](https://developer.apple.com/help/app-store-connect/reference/app-information/age-ratings-values-and-definitions/).

## Answers

| Section | Question | Answer | Why |
|---|---|---|---|
| In-App Controls | Parental controls, Age assurance | No | Neither exists in `apps/mobile/src/app` |
| Capabilities | Unrestricted web access | No | The only web view is the card editor, from inside the app (`apps/mobile/src/richdom.tsx`). The privacy and support links open in the phone's browser |
| | User-generated content | No | Nothing is shared with other users. The app has no accounts and no public space |
| | Messaging and chat | No | Users cannot contact each other. The chat partner is AI (`apps/mobile/src/app/chat.tsx`) |
| | Social media, Shared location, Advertising | No | None in `apps/mobile/package.json` or the code |
| Mature Themes | Profanity, horror, alcohol, tobacco, drugs, dating and relationships | None | Work topics only (`packages/core/src/default-content.ts`) |
| Medical or Wellness | Medical information, health topics | None | One example sentence mentions a doctor's appointment. It gives no advice |
| Sexuality or Nudity | All | None | |
| Violence | All | None | |
| Chance-Based Activities | Gambling, contests, loot boxes | None | The learner scores only their own answers |

These answers give **4+** by Apple's table.

## The AI chat

Apple's definitions page has no question about AI. If App Store Connect shows one, the answer is: **yes, the app has an AI chat that writes free text.** The review notes say so too.

The answers above describe the content that comes with the app. The AI can write something else. The app gives each partner a work role (`packages/core/src/provider.ts`), but LingOS has no filter of its own: it depends on the AI company's filters.

## Raise it to 18+

Recommended: under "Age Categories and Override", choose **Override to Higher Age Rating, 18+**.

- Google's terms for Gemini do not allow it in apps that are for people under 18 or likely to be used by them ([terms](https://ai.google.dev/gemini-api/terms)), and the learner can choose Gemini (`AI_SERVICE` in `packages/core/src/ai.ts`).
- The app is made for work, and the privacy policy says it is not for children.
- 4+ does not fit well with an open AI chat.

The owner decides. Lower than 18+ makes sense only if Gemini is taken out of the app.

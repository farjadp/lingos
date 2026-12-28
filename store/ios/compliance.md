# Other questions

## Export compliance

`ITSAppUsesNonExemptEncryption` is `false` (`usesNonExemptEncryption` in `apps/mobile/app.json`), so App Store Connect should not ask again for each build.

Why: the app uses only the encryption of iOS, https and the Keychain (`expo-secure-store` in `apps/mobile/src/lib/device.ts`). It has no encryption code of its own. The backup file is not encrypted. The encryption of saved AI keys (`apps/web/src/server/keys.ts`) runs on the server and is not in the app. [Apple's overview](https://developer.apple.com/help/app-store-connect/manage-app-information/overview-of-export-compliance/)

## Content rights

"Does your app contain, show or access third-party content?" **No**, as long as published content is written for LingOS.

- Situations, cards, words and partners that come with the app are made up for it (`packages/core/src/default-content.ts`).
- Fonts: Vazirmatn and Inter, both under the SIL Open Font License. Icons: Lucide, ISC licence. (`apps/mobile/package.json`)
- The app also downloads content that the admin publishes (`apps/web/src/app/api/content/route.ts`). The owner must be sure of the rights to everything in it.

## Other answers

| Question | Answer | File |
|---|---|---|
| Devices | iPhone only | `supportsTablet: false` in `apps/mobile/app.json` |
| Mac and Apple Vision Pro | Off, not tested | |
| In-app purchases | None | `apps/mobile/package.json` |
| Account deletion | Not needed, no accounts. Local data can be deleted | `apps/mobile/src/app/settings.tsx` |
| Regulated medical device | No | |
| Kids category | No | |
| Release | Manual | |
| Bundle ID | `app.lingos.mobile`. It cannot change after the first upload | `apps/mobile/app.json` |
| Version | `0.3.0`, build `1`. The version page in App Store Connect starts at 1.0 and must match | `apps/mobile/app.json` |
| Price, countries, EU trader status | The owner decides | |

If the app is sold or offered in the EU, Apple asks for a trader status, and a trader's contact details are public there.

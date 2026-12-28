# App Store files

Text and answers for App Store Connect. Copy from here, field by field.

| File | Where it goes |
|---|---|
| [listing.md](listing.md) | Name, subtitle, promotional text, description, keywords, category |
| [review-notes.md](review-notes.md) | App Review Information, Notes |
| [app-privacy.md](app-privacy.md) | App Privacy |
| [age-rating.md](age-rating.md) | App Information, Age Ratings |
| [compliance.md](compliance.md) | Export compliance, content rights, other yes/no questions |
| `screenshots/` | 1206 × 2622 pixels, JPEG without transparency |

Every answer names the file that proves it. If that file changes, check the answer again before the next version.

**Not in this folder, because the repository is public:** the server address, the reviewer's access key, contact name, email, phone and the Apple Team ID. Type them only in App Store Connect.

Apple's rules were read on 28 December 2026. Read them again before each submission.

## Build settings for a store build

`EXPO_PUBLIC_SITE_URL` is the public https address of the web app, with no path. The app uses it for the links to the privacy policy and support in «بیشتر» (`apps/mobile/src/app/more.tsx`). Without it, those links show only after the learner enters a server address, and guideline 5.1.1(i) asks for a link that is easy to find.

On the server, set `LINGOS_CONTACT_EMAIL` (`apps/web/.env.example`). Without it, `/support` has no contact address, and Apple asks for one.

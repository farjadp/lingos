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

AI in the app works with each user's own key for OpenAI, Google Gemini or Anthropic, so no public server is needed. Only the privacy and support pages need a public https address.

**Not in this folder, because the repository is public:** the reviewer's AI key, contact name, email, phone and the Apple Team ID. Type them only in App Store Connect.

Apple's rules were read on 28 December 2026. Read them again before each submission.

## Build settings for a store build

`EXPO_PUBLIC_SITE_URL` is the public https address of the pages below, such as `https://farjadp.github.io/lingos`. The app uses it for the links to the privacy policy and support in «بیشتر» (`apps/mobile/src/app/more.tsx`). Without it, those links show only after the learner connects a server of their own, and guideline 5.1.1(i) asks for a link that is easy to find.

## Public pages

Apple needs a public https address for the privacy policy and support. `npm run pages` saves these four pages as plain files in `apps/web/out`: no server, database, admin panel or key goes with them.

```bash
npm run build:server
LINGOS_CONTACT_EMAIL=<contact address> npm run pages
```

The contact address becomes public on the pages. The command stops without one, because Apple asks for it. Never write it in this repository.

To publish with GitHub Pages, once this work is on `main`:

1. Repository Settings, Pages, Source: **GitHub Actions**.
2. Settings, Secrets and variables, Actions, Variables: add `LINGOS_CONTACT_EMAIL`. `LINGOS_OPERATOR_NAME` is optional.
3. Actions, "Publish privacy and support pages", **Run workflow**. It runs only by hand.
4. Open the four addresses: `/privacy`, `/privacy/en`, `/support`, `/support/en`.
5. Build the app with `EXPO_PUBLIC_SITE_URL` set to the same address.

After any change to these pages, run step 3 again.

With a domain of your own, set it in Settings, Pages, before the store build: the address stays inside the app. Another static host works too, with the files in `apps/web/out`.

# Listing

Main language: **English (Canada)**. Persian is not one of the App Store's languages, so the description has a Persian part. [Apple's list](https://developer.apple.com/help/app-store-connect/reference/app-information/app-store-localizations/)

Limits: [app information](https://developer.apple.com/help/app-store-connect/reference/app-information/app-information/), [version information](https://developer.apple.com/help/app-store-connect/reference/app-information/platform-version-information/).

## Name (30 letters at most)

```name
LingOS: English for Work
```

A public search in Canada and the United States on 28 December 2026 found no app with exactly this name or "LingOS". It found "Lingos Vokabeltrainer" (Education) and "League of Lingos" (Games). This is not proof: only App Store Connect says if a name is free, and a similar name in the same category can lead to a complaint.

## Subtitle (30 at most)

```subtitle
Practice for Persian speakers
```

## Promotional text (170 at most)

```promo
Bring one moment from work that you could not say in English. Answer first, then see a sample, fix one thing and try the same skill in a new situation.
```

## Keywords (100 bytes at most)

```keywords
farsi,iranian,vocabulary,flashcards,speaking,meeting,email,phrases,translate,repetition,dictionary
```

## Description (4000 at most)

```description
LingOS is English practice for Persian speakers, built around real moments at work. The whole app is in Persian.

HOW IT WORKS
Write down a moment you could not handle in English: a client asked for an earlier date, or your manager wanted to skip a test. LingOS turns it into an exercise.

• You answer first. Hints, samples and AI come after your own answer, not before it.
• You compare, score yourself and improve one thing.
• Later you use the same skill in a new situation, without help.

A SHORT PLAN FOR EACH DAY
The first screen shows what to do today, about how long it takes and what the next seven days look like. You choose how many new words and cards you want each day.

CARDS
• Spaced review with four grades
• Two-way cards and cards with blanks
• Pictures, sound recordings, colours and lists on a card
• Decks and tags

WORDS
• Search in Persian or English
• Pronunciation, examples and the difference between similar words
• Add your own words, one at a time or many at once
• Spelling practice

PROGRESS
See your reviews, your answers without help and the mistakes you repeat.

YOUR DATA
There is no account, no advertising and no tracking. Your cards, answers and chats are stored on your phone. You can save a backup file, restore it or delete everything.

OPTIONAL AI FEATURES
These need your own API key from OpenAI, Google (Gemini) or Anthropic (Claude). The key does not come with the app, and that company charges your account for its use. Everything above works without a key.
• Conversation with made-up work partners
• Translation for the person you are talking to
• One suggestion about your answer
• Words from a photo
• Speech to text (OpenAI or Gemini key)
Your key stays in the secure storage of your phone, and requests go straight to the company you chose. Before the first request, the app names the AI company that will receive your text, photo or sound and asks for your permission. You can withdraw it at any time. AI can be wrong.

The app comes with a small starter set of situations, cards and words. You add your own from there.


فارسی

LingOS تمرین انگلیسی برای فارسی‌زبان‌هاست و از موقعیت‌های واقعی کار شروع می‌شود. همهٔ برنامه فارسی است.

یک لحظه از کارت را بنویس که نتوانستی به انگلیسی بگویی. اول خودت جواب می‌دهی. بعد نمونه را می‌بینی، یک نکته را بهتر می‌کنی و همان مهارت را در موقعیتی تازه امتحان می‌کنی.

• برنامهٔ کوتاه هر روز و نگاهی به هفت روز بعد
• مرور کارت‌ها با فاصلهٔ زمانی، با عکس، صدا و جای خالی
• واژه‌ها با تلفظ، مثال و فرق کلمه‌های نزدیک
• دفتر خطاها و نمودار پیشرفت
• بدون حساب کاربری، تبلیغ و ردیابی
• کارت‌ها، جواب‌ها و گفت‌وگوها روی گوشی خودت

گفت‌وگو با هوش مصنوعی، ترجمه، بازخورد، عکس و تبدیل صدا به متن اختیاری‌اند. برای آن‌ها کلید API خودت از OpenAI، Google (Gemini) یا Anthropic (Claude) لازم است که همراه برنامه نیست و هزینه‌اش را همان شرکت از حسابت می‌گیرد. کلید در حافظهٔ امن گوشی می‌ماند. پیش از اولین درخواست، برنامه نام شرکت هوش مصنوعی را می‌گوید و اجازه می‌گیرد.
```

### What proves each claim

| Claim | File |
|---|---|
| Answer before hint, sample or AI | `apps/mobile/src/app/run.tsx` |
| Self-score, rewrite, new situation | `apps/mobile/src/app/run.tsx` |
| Add your own situation | `apps/mobile/src/app/capture.tsx` |
| Today, minutes, next seven days, new per day | `apps/mobile/src/app/(tabs)/index.tsx`, `packages/core/src/plan.ts` |
| Four grades | `apps/mobile/src/app/(tabs)/review.tsx`, `packages/core/src/scheduler.ts` |
| Card types, pictures, sound, formatting | `apps/mobile/src/app/card.tsx`, `packages/core/src/cardtext.ts` |
| Word search, add one or many, spelling | `apps/mobile/src/app/(tabs)/words.tsx`, `add-word.tsx`, `new-words.tsx` |
| Mistakes and charts | `apps/mobile/src/app/errors.tsx`, `insights.tsx` |
| Backup, restore, delete | `apps/mobile/src/app/settings.tsx` |
| Own API key, straight to the company | `openOwnAi` and `askOwnAi` in `packages/core/src/provider.ts`, `useAi` in `apps/mobile/src/lib/app.tsx` |
| Key in secure storage | `savedAi` in `apps/mobile/src/lib/device.ts` |
| Permission by company name, withdrawal | `useConsent` in `apps/mobile/src/lib/app.tsx`, `aiConsent` in `packages/core/src/ai.ts`, `apps/mobile/src/app/settings.tsx` |
| Small starter set | `packages/core/src/default-content.ts` |

## Category

Primary: **Education**. Apple's own examples for it include "vocabulary" and "language learning". Secondary: **Reference**, or leave it empty. [Categories](https://developer.apple.com/app-store/categories/)

## Addresses

- Privacy policy: `https://<public address>/privacy/en`. In the app: `/privacy`.
- Support: `https://<public address>/support/en`
- Marketing address: leave empty.
- Copyright: `2026 <name of the owner or company>`. The owner decides which.

# App Review notes

Paste the block into App Review Information, Notes (4000 bytes at most). Replace the mark in `< >` **only in App Store Connect**, never here. "Sign-in required": off, because the app has no accounts.

```notes
LingOS is English practice for Persian speakers. The interface is in Persian (right to left), so button names are given here in both languages. There are no accounts, purchases, ads or tracking.

1. WITHOUT AI (no setup)
- امروز (Today) opens first. Choose how many new cards you want per day and press «شروع» (Start).
- The tabs are: امروز (Today), تمرین (Practice), مرور (Review), واژه‌ها (Words), گفت‌وگو (Talk).
- Practice: open a situation, type an answer in English and press «ثبت پاسخ» (Save answer). The sample appears only after your own answer.
- Review: show the answer, then choose one of four grades.
- «بیشتر» (More), at the top of Today, has decks, mistakes, progress and settings.

2. AI FEATURES (optional, with the user's own key)
Each user enters their own API key from OpenAI, Google or Anthropic. We do not sell keys or AI access, and the key unlocks nothing else. Requests go from the phone straight to that company. For this review:
- Service: OpenAI
- API key: <REVIEW KEY>
Open «بیشتر» (More), then «تنظیمات و داده» (Settings and data). In the first AI card, choose OpenAI, enter the key and press «بررسی و ذخیره» (Check and save).
The card «سرور شخصی (اختیاری)» (Personal server, optional) is only for people who run their own LingOS server. Leave it empty.

Then try:
- Talk: choose a partner, type a sentence and press «ارسال» (Send).
- Words, «چطور بگویم؟» (How do I say it?): type a sentence and press «ترجمه با هوش مصنوعی» (Translate with AI).
- Practice: after your answer, «یک نکته بگو» (Give me one tip).
- Words, «از روی عکس» (From a photo): take or choose a photo of an object and press «ارسال عکس» (Send photo).
- Microphone button beside a text field: speech to text.

3. PERMISSION BEFORE SENDING (guideline 5.1.2)
Before the first request to an AI company, the app shows its name (OpenAI, Google or Anthropic), says what is sent and asks. «نه» (No) sends no text, photo or sound. «اجازه می‌دهم» (I allow) is remembered for that company. To withdraw it, use «پس گرفتن اجازه» in Settings and data.

4. AI CHAT
The partners are fictional people for work conversations. They are labelled as AI and are not real users. There is no contact between users and nothing is published. AI answers are free text and can be wrong. A user can report an unsuitable answer through the support page.

5. DATA
Cards, answers and chats are stored on the phone only. «پاک کردن همه چیز» in Settings and data deletes them and the key. The key is in the iOS Keychain and not in backup files.

6. DEVICE PERMISSIONS
- Camera and photos: a picture for a card, or words from a photo.
- Microphone: a recording for a card, or speech to text.
- Local network: only if the user enters the address of their own server.
None is needed for practice, review or words.
```

## Before sending

- The review key must work until the review ends. Make a separate OpenAI key only for the review, in its own project with a low spending limit, and delete it after the review.
- Point 4: the label is in `apps/mobile/src/app/(tabs)/talk.tsx` and `apps/mobile/src/app/chat.tsx`.
- Contact name, email and phone are required by Apple. The owner types them in App Store Connect.

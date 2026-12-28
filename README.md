<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/logo-dark.svg">
  <img src="docs/images/logo-light.svg" alt="LingOS" width="280">
</picture>

**English practice for Persian speakers, built around real work moments.**

[![CI](https://github.com/farjadp/lingos/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/farjadp/lingos/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-1D5B34)](LICENSE)
[![Next.js 16](https://img.shields.io/badge/Next.js-16-080808?logo=nextdotjs)](apps/web)
[![Expo SDK 58](https://img.shields.io/badge/Expo_SDK-58-080808?logo=expo)](apps/mobile)
[![TypeScript](https://img.shields.io/badge/TypeScript-080808?logo=typescript)](packages/core)

**English** · [فارسی](README.fa.md)

[Quick start](#-quick-start) · [Guide](docs/guide.md) · [Self-hosting](docs/self-hosting.md) · [Contributing](CONTRIBUTING.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/hero-dark.webp">
  <img src="docs/images/hero-light.webp" alt="LingOS in a browser and on a phone. The browser shows today's plan in Persian: three cards, ten new words and one work situation, with the question “Is a September launch still viable?”. The phone shows a chat with a made-up project manager." width="100%">
</picture>

</div>

The meeting is over, and only now the right sentence comes to you. LingOS starts from that moment: you answer first, fix one thing, and try the same skill again in a new situation.

It is a free, personal project. Nothing is sold and there is no hosted service: you run your own copy. The app is in Persian and the practice is in English.

## ✨ What it does

- **Today**: a short plan with cards, new words and one work situation, and a look at the next seven days.
- **Practice**: ready-made situations or your own. Hints wait until you ask. The sample and AI stay closed until you answer.
- **Review**: spaced repetition with [FSRS](https://github.com/open-spaced-repetition/ts-fsrs). Cards can have two directions, blanks, pictures and sound.
- **Words**: search in Persian or English, with examples, spelling practice and the difference between similar words.
- **Mistakes and progress**: a notebook of the errors you repeat, and charts of your reviews and answers.
- **Admin**: write the content, import and export it, and go back to an earlier version.
- **With AI, if you want it**: made-up conversation partners, one sentence for different audiences, one suggestion about your answer, and words from a photo.

<p align="center">
  <img src="docs/images/web-practice.webp" width="49%" alt="Practice: your first answer, the sample below it, and a button that asks AI for one suggestion.">
  <img src="docs/images/web-review.webp" width="49%" alt="Review: an open card, “We found an issue during testing.”, and four buttons from “I forgot” to “It was easy”, each with the time of the next review.">
</p>
<p align="center">
  <img src="docs/images/web-words.webp" width="49%" alt="Words: the entry “viable” with its Persian meaning, an example, and how it differs from “feasible”.">
  <img src="docs/images/web-admin.webp" width="49%" alt="Admin panel: the number of situations, card decks, words, audience sentences and partners, published and draft.">
</p>
<p align="center">
  <img src="docs/images/phone-today.webp" width="24%" alt="Phone: today's plan with a button to start the review.">
  <img src="docs/images/phone-practice.webp" width="24%" alt="Phone: a question about the launch date and a box for your own answer.">
  <img src="docs/images/phone-review.webp" width="24%" alt="Phone: the open card “Could we push it back a week?” with four grades.">
  <img src="docs/images/phone-chat.webp" width="24%" alt="Phone: a dark chat screen where a wrong sentence gets a short correction.">
</p>

<sub>Real screens with made-up content. The phone pictures come from the app running in a browser, and the chat reply from a test service.</sub>

## 🔁 How one practice goes

```mermaid
flowchart TD
    save["Save a moment when<br/>you had no words"] --> answer["Answer first, on your own"]
    answer --> fix["See a sample and<br/>fix one thing"]
    fix --> card["Keep a useful phrase<br/>as a card"]
    card --> review["Review it when<br/>it is due"]
    fix --> test["Another day: same skill,<br/>new situation"]
    test --> score["Give yourself 0, 1 or 2"]
    score --> save
```

1. Save a moment from work, or pick a ready-made one.
2. Answer in English. Your first answer is kept and never overwritten.
3. Compare it with a sample and rewrite one thing.
4. Keep a phrase as a card. It comes back when it is due.
5. On another day, use the same skill in a new situation. **That score is the one that counts**, and you give it yourself. AI never scores for you.

## 🔒 Your data

- Your answers, cards and chats **stay in your browser or on your phone**. The server never stores what you write.
- Text, sound or a photo goes to an AI service **only after you press the button for it**.
- On the phone, your own AI key stays in secure storage and goes only to its own service.
- There are no accounts, ads or tracking.
- Devices do not sync yet. You move your data with a backup file from Settings.

The server keeps the shared content and its history, the settings and the admin sign-in. For each AI request it also saves the time, task, model, size and a code made from the internet address, but not the text. The app shows the full privacy text at `/privacy/en`.

## 🚀 Quick start

You need Git and [Docker](https://docs.docker.com/get-started/get-docker/).

```bash
git clone https://github.com/farjadp/lingos.git && cd lingos
```

Keep it on this computer only. Without this line, your whole home network can open it:

```bash
echo "LINGOS_BIND=127.0.0.1" >> .env
```

Choose an admin password, then start:

```bash
docker compose run --rm password
```

```bash
docker compose up -d --build --wait
```

Open http://localhost:3000 for the app and http://localhost:3000/admin for the admin panel. If port 3000 is busy, add `LINGOS_PORT=3100` to `.env` and start again.

**Do not open the admin panel to the internet.**

<details>
<summary><b>Without Docker</b></summary>

You need Node.js 20.19 or newer. Content is kept in a small local database in `apps/web/.data`.

```bash
npm install
```

```bash
npm run admin:password
```

```bash
npm run build
```

```bash
npm start
```

</details>

Next: [AI, phone, cards and words](docs/guide.md) · [updates, backup and restore](docs/self-hosting.md)

## 🧩 How it is built

```mermaid
flowchart TD
    subgraph devices["Your devices: answers, cards and chats stay here"]
        web["Web app"]
        phone["Phone app"]
    end
    subgraph own["Your server: content, settings, AI usage counts"]
        server["Admin and API"] --- db[("Database")]
    end
    ai["AI service you choose<br/>(optional)"]
    server -->|"published content"| web
    server -->|"published content<br/>(optional)"| phone
    web -.->|"only when you press"| server
    server -.->|"passes it on"| ai
    phone -.->|"your own key,<br/>only when you press"| ai
```

The server gives published content to the web app and, if you connect it, to the phone app. The phone also works without a server, with the content inside it. Dotted lines are AI requests. From the web they pass through your server. From the phone they go straight to the service with your own key, or through your server if you have no key.

| Folder | What is in it |
|---|---|
| [`apps/web`](apps/web) | Learner web app, admin panel and API (Next.js) |
| [`apps/mobile`](apps/mobile) | App for iOS and Android (Expo) |
| [`apps/site`](apps/site) | Public home page, not published yet |
| [`packages/core`](packages/core) | Shared rules: content, scheduler, backup, AI |
| [`content`](content) | A pack of 200 work words and 20 situations, ready to import |
| [`docs`](docs) | Guides and pictures |
| [`store/ios`](store/ios) | Text and answers for the App Store |

## 🗺️ Roadmap

| | State |
|---|---|
| Web app and admin on your own computer | ✅ Works |
| iOS and Android app | 🟡 Runs from this code, not in the stores |
| Home page | 🟡 In this repository, not published |
| Web app as plain files that also works offline | 🔧 In progress, [#12](https://github.com/farjadp/lingos/pull/12) |
| Encrypted sync between your own devices | 🔧 In progress, [#7](https://github.com/farjadp/lingos/pull/7) and [#13](https://github.com/farjadp/lingos/pull/13) |
| Small sync server for your own Cloudflare account | 🔧 In progress, no code here yet |
| Mac app, browser extension, small Apple Watch app | 💭 Planned, no code here yet |

There are no dates. What has changed so far is in the [changelog](CHANGELOG.md).

## 🤝 Take part

Found a bug or a wrong sentence? [Open an issue](https://github.com/farjadp/lingos/issues/new/choose). For code, read [CONTRIBUTING.md](CONTRIBUTING.md) first. For a security problem, follow [SECURITY.md](SECURITY.md) and do not open a public issue. Everyone here follows the [code of conduct](CODE_OF_CONDUCT.md).

## 📄 License

LingOS is under the [MIT License](LICENSE). You may use, change and share it, also commercially, if you keep the copyright notice and the license text.

The MIT License covers the code and content. It does not cover the LingOS name, logo and app icon. If you publish your own version, give it another name and mark.

Parts made by others keep their own licenses. They are not stored in this repository: `npm install` downloads them, and each package has its license text.

- Fonts: [Vazirmatn](https://github.com/rastikerdar/vazirmatn), [Inter](https://github.com/rsms/inter) and [Schibsted Grotesk](https://github.com/schibsted/schibsted-grotesk), SIL Open Font License 1.1.
- Icons: [Lucide](https://lucide.dev), ISC License. Some come from Feather, MIT License.
- Review schedule: [ts-fsrs](https://github.com/open-spaced-repetition/ts-fsrs), MIT License.

If you share a built app or a Docker image, include the licenses of the packages inside it.

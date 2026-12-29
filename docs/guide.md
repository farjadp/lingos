# Using LingOS

What to do after the [quick start](../README.md#-quick-start). For updates, backups and a public address, see [self-hosting](self-hosting.md).

- [Admin password](#admin-password)
- [AI (optional)](#ai-optional)
- [On your phone](#on-your-phone)
- [Cards](#cards)
- [Words](#words)
- [Your data](#your-data)

## Admin password

`docker compose run --rm password`, or `npm run admin:password` without Docker, asks for a password and also makes an access key for the AI parts. Only a hash of the password is saved, in `apps/web/.env.local`, which Git ignores.

With Docker, run `docker compose up -d --build` again after you change that file or pull new code. All settings are listed in [`apps/web/.env.example`](../apps/web/.env.example).

If wrong guesses block a new browser, use one that has signed in before, or wait until 15 minutes pass without guesses.

## AI (optional)

Without AI, practice, review, dictionary and ready-made sentences all work.

1. Open http://localhost:3000/admin/ai and enter a key for OpenAI, Google Gemini or Claude. One is enough.
2. Choose the models, test the connection and turn AI on.
3. In the app, open Settings and enter the value of `LINGOS_ACCESS_KEY` from `apps/web/.env.local`.

Keys are saved encrypted, and the secret that opens them stays in `apps/web/.env.local`. If you change `LINGOS_ACCESS_KEY`, enter the keys again. You can also set `OPENAI_API_KEY`, `GEMINI_API_KEY` or `ANTHROPIC_API_KEY` in that file.

Speech to text needs an OpenAI or Gemini key, because Claude does not take sound. The model is chosen for you. On a computer, Chrome and Safari can do it themselves, with no key.

## On your phone

**In the browser, with nothing to install.** The server must be open to your home network, so leave out `LINGOS_BIND`. You need Node.js and `npm install` once. With the server running:

```bash
npm run phone
```

Scan the code with the phone's camera. Browsers do not open the microphone on a plain `http` home address, so there use the microphone on the phone keyboard. To keep it like an app, open the browser's share menu and choose "Add to Home Screen". Do it before you practise: on iPhone the home screen app keeps its own data, apart from Safari.

**The mobile app itself.** It is not in the stores yet.

```bash
npm run mobile
```

Scan this code with Expo Go, not the camera alone. Expo Go must support the same SDK as this app (58). If your store has an older one, build it on your own iPhone with a cable: `npx expo run:ios --device` in `apps/mobile`.

In the app settings, enter the address of your server, for example `http://192.168.1.10:3000`. The phone and the server must be on the same Wi-Fi. Outside your home network the address must be https.

Review, practice and the word list work with no server and no AI. For AI in the app, open Settings and enter your own key for OpenAI, Google Gemini or Claude. The phone then connects straight to that service, and the key stays in the phone's secure storage. Without a key of its own, the app uses the AI of the server it is connected to.

Every text field has a microphone button. It turns speech into text with an OpenAI or Gemini key.

## Cards

Open Decks (دسته‌ها), then "کارت تازه". There are three types: basic, both directions, and blanks (`We need to {{iron out}} the details.`).

Text can be bold, italic, underlined, coloured, highlighted, raised or lowered, with bulleted and numbered lists. A card can have pictures, sound files, your own recordings and tags. On the web you can pin a field for the next card and save with Ctrl or ⌘ + Enter.

Cards can be changed later without losing their review history. Pictures are made smaller. Pictures and sounds stay on the device and go into the backup file.

## Words

**Your own words.** Open Words (واژه‌ها) and choose "واژهٔ تازه". Add one word with its meaning, or paste a list with one word on each line, such as `deadline: مهلت`. These words stay on your device and come before the ready-made ones.

**Words for everyone who uses your server** come from the admin panel. In the admin word list, open the table import and paste a CSV with `headword,pos,fa,definition,example,exampleFa,topic`. Rows come in as drafts, so you can check and publish them together. You choose how many new words a day you meet, from 5 to 20.

**The ready-made pack.** [`content/work-pack.json`](../content/work-pack.json) has 200 work words and 20 situations. In the admin panel open "ورود و خروج داده", choose the file, look at the report and confirm. Everything arrives as a draft. Import it once: importing it again turns items you have published back into drafts.

## Your data

Answers, cards and chats stay in your browser or phone. There is no automatic sync: move them with a backup file from Settings. The backup file has no password, so keep it private.

The server never stores what you write. It keeps shared content, its history, settings, the admin sign-in and a row for each AI request, without its text.

Text and photos are sent to an AI provider only when you press the button for it. Speech to text on the web uses your browser's own service when it has one. If not, the recording goes to your server and then to the AI provider, only after you press the microphone. LingOS does not keep the sound.

## Make the pictures of the README again

```bash
npm run build:server && npm run bundle -w apps/mobile
```

```bash
npx playwright install chromium
```

```bash
node docs/pictures.mjs
```

It starts its own server on port 4390 with a temporary database and a fake AI service, and writes only to `docs/images`.

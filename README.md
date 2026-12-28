# LingOS

Practise English for real work moments. Persian interface. Admin panel, web app and mobile app.

1. Save a moment when you could not find the words.
2. Answer first. Hints, samples and AI stay closed until you do.
3. Fix one thing and send useful phrases to spaced review (FSRS).
4. Try the same skill in a new situation. That score is what counts.

It also has a dictionary, sentences for different audiences, conversation partners, and photo vocabulary.

## Run it with Docker

Set the admin password once. It also makes an access key for the AI parts. Only a hash of the password is saved, in `apps/web/.env.local`.

```bash
docker compose run --rm password
```

```bash
docker compose up -d --build
```

Open http://localhost:3000 for the app and http://localhost:3000/admin for the admin panel. Content is kept in PostgreSQL, in a Docker volume. If port 3000 is busy, put `LINGOS_PORT=3100` in a file named `.env` next to `compose.yaml`. After you change `apps/web/.env.local`, or pull new code, run the second command again.

`docker compose down` stops it and keeps the data. Adding `-v` deletes the content database.

## Run it without Docker

Needs Node.js 20.19 or newer.

```bash
npm install
```

Set the admin password. It also makes an access key for the AI parts. Only a hash of the password is saved, in `apps/web/.env.local`.

```bash
npm run admin:password
```

```bash
npm run build
```

```bash
npm start
```

Open http://localhost:3000 for the app and http://localhost:3000/admin for the admin panel. Content is kept in a small local database in `apps/web/.data`. For PostgreSQL, set `DATABASE_URL`. All settings are in `apps/web/.env.example`.

**Keep admin on your own computer or home network. Do not open it to the internet.**

If wrong guesses block a new browser, use one that has signed in before, or wait until 15 minutes pass without guesses.

## AI (optional)

Open http://localhost:3000/admin/ai and enter a key for OpenAI, Google Gemini or Claude. One is enough. Then choose the models, test the connection and turn AI on. Keys are saved encrypted, and the secret that opens them stays in `apps/web/.env.local`. If you change `LINGOS_ACCESS_KEY`, enter the keys again. You can also set `OPENAI_API_KEY`, `GEMINI_API_KEY` or `ANTHROPIC_API_KEY` in that file. In the app, open Settings and enter the value of `LINGOS_ACCESS_KEY`.

Speech to text needs an OpenAI or Gemini key, because Claude does not take sound. The model is chosen for you. On a computer, Chrome and Safari can do it themselves, with no key.

Without AI, practice, review, dictionary and ready-made sentences all work.

## Mobile

The quickest way needs no app. With the server running:

```bash
npm run phone
```

Scan the code with the phone's camera. Browsers do not open the microphone on a plain `http` home address, so there use the microphone on the phone keyboard. To keep it like an app, open the browser's share menu and choose "Add to Home Screen". Do it before you practise: on iPhone the home screen app keeps its own data, apart from Safari.

For the mobile app itself:

```bash
npm run mobile
```

Scan this code with Expo Go, not the camera alone. Expo Go must support the same SDK as this app (58); if your store has an older one, build it on your own iPhone with a cable: `npx expo run:ios --device` in `apps/mobile`. In the app settings, enter the address of your server, for example `http://192.168.1.10:3000`. The phone and the server must be on the same Wi-Fi. Outside your home network the address must be https.

Review, practice and the word list work with no server and no AI. For AI in the app, open Settings and enter your own key for OpenAI, Google Gemini or Claude. The phone then connects straight to that service, and the key stays in the phone's secure storage. Without a key of its own, the app uses the AI of the server it is connected to.

Every text field has a microphone button. It turns speech into text with an OpenAI or Gemini key.

## Your data

Answers, cards and chats stay in your browser or phone. There is no automatic sync: move them with a backup file from Settings. The server keeps only shared content, settings and AI usage counts. Text and photos are sent to an AI provider only when you press the button for it. Speech to text on the web uses your browser's own service when it has one. If not, the recording goes to your server and then to the AI provider, only after you press the microphone. LingOS does not keep the sound.

## Card editor

Decks, then "کارت تازه". Three types: basic, both directions, and blanks (`We need to {{iron out}} the details.`). Text can be bold, italic, underlined, coloured, highlighted, raised or lowered, with bulleted and numbered lists. A card can have pictures, sound files, your own recordings and tags. On the web you can pin a field for the next card and save with Ctrl or ⌘ + Enter. Cards can be changed later without losing their review history. Pictures are made smaller. Pictures and sounds stay on the device and go into the backup file.

## Add words

In the app, open Words and choose "واژهٔ تازه". Add one word with its meaning, or paste a list with one word on each line, such as `deadline: مهلت`. These words stay on your device and come before the ready-made ones.

Words for everyone come from the admin panel. In the admin word list, open the table import and paste a CSV with `headword,pos,fa,definition,example,exampleFa,topic`. Rows come in as drafts, so you can check and publish them together. Learners still meet only 5 to 20 new words a day.

`content/work-pack.json` has 200 work words and 20 situations, ready to import. In the admin panel open "ورود و خروج داده", choose the file, look at the report and confirm. Everything arrives as a draft. Import it once: importing it again turns items you have published back into drafts.

## Project

`apps/web` (Next.js), `apps/mobile` (Expo), `packages/core` (shared logic). Rules and commands for contributors and agents are in `CLAUDE.md`. Your own server, updates, backup and restore: `docs/self-hosting.md`.

## License

LingOS is under the [MIT License](LICENSE). You may use, change and share it, also commercially, if you keep the copyright notice and the license text.

The MIT License covers the code and content. It does not cover the LingOS name, logo and app icon. If you publish your own version, give it another name and mark.

Parts made by others keep their own licenses. They are not stored in this repository: `npm install` downloads them, and each package has its license text.

- Fonts: [Vazirmatn](https://github.com/rastikerdar/vazirmatn) and [Inter](https://github.com/rsms/inter) in the web and phone apps, and [Rubik](https://github.com/googlefonts/rubik) on the website. SIL Open Font License 1.1.
- Icons: [Lucide](https://lucide.dev), ISC License. Some come from Feather, MIT License.
- Review schedule: [ts-fsrs](https://github.com/open-spaced-repetition/ts-fsrs), MIT License.

If you share a built app or a Docker image, include the licenses of the packages inside it.

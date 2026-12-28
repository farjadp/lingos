# LingOS

Practise English for real work moments. Persian interface. Admin panel, web app and mobile app.

1. Save a moment when you could not find the words.
2. Answer first. Hints, samples and AI stay closed until you do.
3. Fix one thing and send useful phrases to spaced review (FSRS).
4. Try the same skill in a new situation. That score is what counts.

It also has a dictionary, sentences for different audiences, conversation partners, and photo vocabulary.

## Run it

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

## AI (optional)

Put `OPENAI_API_KEY` or `GEMINI_API_KEY` in `apps/web/.env.local` and restart. In the admin panel choose the models, test the connection and turn AI on. In the app, open Settings and enter the value of `LINGOS_ACCESS_KEY`.

Without AI, practice, review, dictionary and ready-made sentences all work.

## Mobile

```bash
npm run mobile
```

Scan the code with Expo Go. In the app settings, enter the address of your server, for example `http://192.168.1.10:3000`. The phone and the server must be on the same Wi-Fi. Outside your home network the address must be https.

Review, practice and the word list work with no server. To speak instead of type, use the microphone on the phone keyboard.

## Your data

Answers, cards and chats stay in your browser or phone. There is no automatic sync: move them with a backup file from Settings. The server keeps only shared content, settings and AI usage counts. Text and photos are sent to an AI provider only when you press the button for it. Speech to text on the web uses your browser's own service.

## Project

`apps/web` (Next.js), `apps/mobile` (Expo), `packages/core` (shared logic). Rules and commands for contributors and agents are in `CLAUDE.md`.

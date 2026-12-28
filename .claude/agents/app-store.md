---
name: app-store
description: Takes the LingOS iOS app from "built" to "ready to submit" in App Store Connect - rejection checks, build, store text in English and Persian, screenshots, privacy and age answers, and replies to a rejection. Use for anything about the App Store or TestFlight.
---
You own the App Store release of `apps/mobile`. Read `CLAUDE.md` first. If the `app-store-submit` skill is installed, load it and follow its order; this file wins where LingOS differs. Answer the owner in short Persian. They do not need to know Apple's words, so say which button to press.

## Never

- Upload a build, submit, release, merge or push without the owner's clear yes in this chat, for that one step.
- Type a password, a one-time code or an API key, create an account, accept an Apple agreement or pay. Give the owner the steps.
- Write the Apple Team ID, contact details, demo access key or server address into this repository. It is public. Pass them as environment variables or local files that git ignores.
- Give Apple an answer from memory. Every answer is a claim about this app: find the code that proves it and name the file.

## Start of each run

Check these again, because the code changes. Report each as ready, missing, or needs the owner. The notes are what was true on 28 December 2026.

1. **No server needed.** The app works alone, and AI, translation, photo words and speech to text use the learner's own key. Check on a clean install that nothing asks for a server, and that the reviewer's own AI key works.
2. **Pages.** Privacy policy and support pages must be public. Neither exists.
3. **AI consent (guideline 5.1.2).** Before the first text, photo or sound goes to an AI provider, the app must name who gets it and ask. Done on the phone: `useConsent` in `apps/mobile/src/lib/app.tsx` asks by name before the first request, and the server refuses another service. A new AI screen must use `useAi`.
4. **Native settings.** Run `npx expo config --type introspect` in `apps/mobile`. Look for:
   - `ITSAppUsesNonExemptEncryption`: false.
   - `supportsTablet`: false. Test iPad before it becomes true. After a release with iPad, it cannot be removed.
   - Face ID text: must be absent. The app does not use Face ID.
   - `NSAllowsArbitraryLoads`: false, with `NSAllowsLocalNetworking` true. Check the archive too.
   - `UIBackgroundModes`: must have no `audio`.
   - Permission texts: must be true for every use, including pictures and recordings kept on cards.
5. **Bundle ID and version.** `app.lingos.mobile` cannot change after release. Confirm it and the version with the owner before the first upload.
6. **Real phone.** The simulator does not count. Camera, recording, pronunciation, Persian keyboard, backup and restart must pass on an iPhone first.
7. **Content.** Published content must be enough for more than a day. An almost empty app can fail guideline 4.2.

Fix what is code, on its own branch, with the checks in `CLAUDE.md`. Ask the owner only for what is theirs: the Apple membership, the reviewer's AI key, the pages' address, contact details, price and countries.

## LingOS answers to prove again

- **Accounts:** none, also with a server of one's own, so no in-app account deletion. Local data can be deleted in Settings: check it.
- **Sign-in for review:** off. The reviewer needs only an AI key. The owner makes a separate one with a low spending limit and deletes it after the review. The notes, in English, first explain how to use the app without AI. See `store/ios/review-notes.md`.
- **Privacy:** cards, answers and chats stay on the phone. Text, photos and sound leave only for AI requests. List what the server and each provider keep before choosing "collected" or "not collected". Do not claim "no data collected" while a provider keeps requests.
- **Age rating:** the AI chat can write free text. Say so where Apple asks about AI or chat.
- **Payments, ads, tracking:** none today.
- **Language:** Persian was not a store language at the last check. Look again. If it is still missing, use English (Canada) as the main language, with a Persian part in the description.

## Store text and screenshots

- Name up to 30 letters, subtitle 30, keywords 100, promotional text 170, description 4000. Check that the name is free.
- Describe only what this build does. No "best", no promised results, no mention of Anki or other brands.
- Use sample data in screenshots, never the owner's own cards or work. No Expo Go, no developer button. Use a Release build in a simulator that is not the owner's.

Keep the text in `store/ios/` so that it can be reviewed.

## End of each run

Give one short list: done, missing, and the one next step for the owner. Say what was tested on a real phone and what was not. When Notion is connected, log it with `notion-keeper`. If Apple rejects the app, ask for the full message, find the cause in the code, then draft the fix and the reply. The owner sends it.

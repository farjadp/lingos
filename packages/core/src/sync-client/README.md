# Sync client

Joins the merge engine (`../account-sync`) to the learner's own server (`../sync-box`, `apps/server`). Web and phone use the same client. An app adds storage, a network function and screens. No app uses it yet.

```ts
const client = new SyncClient({ db, secrets, crypto, network, now, app, wordsDeck, alone, onStatus });
```

## What an app builds, in this order

1. **`secrets`**: one text, about 1 KB, with the key and the token.
   - Web: an IndexedDB database of its own, not `lingos`.
   - Phone: secure storage with `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`, so that it does not move to another phone.
   - Never in localStorage, a backup, an export or a log.
2. **`db.transaction`**: one database transaction that reads the learner tables and the book, calls `work`, and saves `changes` and `book`. `work` does not wait, so it fits Dexie and SQLite.
   - The book is one value in a new table (`sync`) in the same database. It must be the same database, or a crash could turn unsaved work into deletes. It is not in `TABLES`, so it stays out of backups.
   - For `media`, read only the ids.
   - A new table is a new database version. The backup version does not change.
3. **`db.file`, `db.saveFile`, `db.applyContent`**: `Media.data` by id, and the function that applies the ready-made content after an update of the app.
4. **`crypto`**: `webCrypto()` on the web. The phone builds its own from `expo-crypto` (a new package, ask first) and must pass `checkVectors` in a real build.
5. **`network`**: `fetchNetwork()` on the web. The phone can pass its own `fetch` to it. Check there that a body of 1 MB as `Uint8Array` arrives, and that redirects are refused.
6. **`alone`** (web): `(work) => navigator.locks.request("lingos-sync", work)`. Two windows must not sync at once.
7. **The app's own functions that touch everything:**
   - "Delete everything" calls `await client.disconnect()` first, or it asks whether to delete on all devices. The book holds learner text.
   - Restoring a backup while connected calls `addBackup(dump)`. No answer means that it is joined. An error means that it is not. A question means that it is not joined yet: ask, then `addBackup(dump, { question, choice })` with the same file. Do not use `answer()` for this question: it leaves the file out. A real replace first says that it changes every device and saves a file of the current state.
8. **When to sync**: call `client.sync()` when the app opens, when it comes back to the front, when the network returns, and about 30 seconds after the last change. Without a connection it does nothing. After `server_busy` or `no_network`, wait longer each time.
9. **Screens**, from `status` (below).

Each app needs one test of its own: connect, make a backup file, and search it for the key, the token and the recovery code. The rules are at the top of `../sync-box/box.ts`.

## What the screens show

`status()` and `onStatus` give data, not text.

| Field | Screen |
| --- | --- |
| `connection` | `none`: offer to connect. `removed`: say that everything is still here, and offer to connect again |
| `unfinished` | the answer got lost. `claim`: do it again with the same input. `restart`: `sync` finds out whether it had worked, but never sends it again. While this stays, offer the button again and call `restart()` first without `true` |
| `syncing`, `lastSynced`, `waiting` | the quiet line in settings |
| `problem` | `no_network`, `server_busy` and `daily_limit` pass by themselves. `update_app`: ask for an update. `server_full`: see `storage` |
| `question` | things are gone here. Ask "bring back" or "delete everywhere", then `answer({ question, choice })`. Until then nothing travels |
| `storage` | `NOTICES` in `../sync-box/api.ts` has the text |
| `newCodeNeeded` | warn at once: somebody made a new recovery code. `codeIsMine()` or `lockOut()` |
| `codeToWrite` | show `recoveryCode()`, then call `codeWritten()` |
| `conflicts` | show `conflicts()`, then `conflictsSeen()` |
| `filesOnlyHere`, `unreadable`, `clockWarning` | small notes |

- **First device**: address and setup code, `claim`, then the recovery code. Check typed codes with `readCode` first: it names the group with the mistake.
- **Next device**: on the old one `invite("full")` shows `link` as a QR code and `code` as text, for ten minutes. On the new one `readLink`, show the address, ask, then `connect`.
- **Extension**: `invite("words")`.
- **No device left**: `recover`.
- **Stolen device**: `lockOut([ids])`, look at the list again, write down the new code, `sync`, then `restart()`. When it answers with a list, those things would be lost: show them, and only then `restart(true)`. The other own devices connect again with a new code.
- **A thief was faster**: `empty` with the setup code, then `claim`, on a device that has the data.

Nothing leaves the device before a person presses `claim`, `connect` or `recover`. Only `look` and `empty` also send something, and they are buttons too.

## Known limits

- Every step reads all tables, and the book is saved as one value. Measure this with a few thousand cards on an old phone.
- Files on the server that no card uses any more stay there until a restart.
- When a file on the server is damaged after it was sent, only a restart sends it again. Devices without it try again once a day.
- A lost answer to `connect` or `recover` leaves an unused row in the list of devices. A new code is needed for `connect`.
- `disconnect` while a restart is unfinished forgets its keys. When that restart had worked, the way back is `empty` with the setup code.
- When a backup file is not joined, its pictures and sounds may already be saved on this device.
- Two copies of one phone with the same token look like one device in the list. Their changes are kept apart.
- Work that was done after `disconnect` counts as older than the server's when both changed the same thing. The text that lost is in `conflicts`.
- Tidying looks only at the first 200 packages.
- A change during a sync travels with the next one.

Tests: `apps/server/test/client.test.ts` runs whole devices against the real server. `SEEDS=100 npm run test:worker -w apps/server` cuts the connection at many more places.

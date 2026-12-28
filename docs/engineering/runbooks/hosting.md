# Hosting: deploy, check, back up, restore, roll back

This repository is public. Put no addresses, account names, keys or backup files here.

**State: prepared, not deployed.** The steps on Railway come from its documentation of 28 December 2026 and its command help. They have not been run. The container, health check, backup, restore and rollback parts were rehearsed on a Mac with Docker, on PostgreSQL 17 and 18.

## How it fits together

| Part | Where |
|---|---|
| Image | `Dockerfile`: one Next.js server, runs as a normal user, port from `PORT` |
| Test server and its database | `.railway/railway.ts`. Railway does not read it by itself: a person plans and applies it |
| On your own computer | `compose.yaml`. Its database has no password, so never use this file on a public host |
| Health check | `GET /api/health` |
| Backup and restore | `scripts/db.mjs` |

Railway stops reading `railway.json` and `railway.toml` on 1 January 2027, and new services cannot use them. Do not add one.

Addresses: the official website is on `<domain>` and is its own service. The learner app is on `app.<domain>`, which is the `web` service here. Choose the name before anyone uses the hosted app: the browser ties cards to the address, so moving later leaves them behind.

## Settings

Names only. Values are typed in Railway and kept in a password manager.

| Name | Needed | Notes |
|---|---|---|
| `DATABASE_URL` | Yes | Railway fills it in from its own database |
| `ADMIN_PASSWORD_HASH` | For `/admin` | Without it the admin panel stays closed |
| `LINGOS_ACCESS_KEY` | For AI | Also opens the AI keys saved in the database. **If it is lost or changed, enter those keys again** |
| `LINGOS_CONTACT_EMAIL` | Before the public sees it | Shown on `/privacy` and `/support` |
| `LINGOS_OPERATOR_NAME` | No | Shown on the same pages |
| `OPENAI_API_KEY`, `GEMINI_API_KEY`, `ANTHROPIC_API_KEY` | No | `/admin/ai` is easier |
| `HOSTNAME`, `PORT` | Set in `.railway/railway.ts` | |
| `LINGOS_REQUIRE_POSTGRES` | Set in the image | Without `DATABASE_URL` the health check fails, because the container's own disk is lost on each deploy |

Test and live use different databases and different keys.

## Health check

| Answer | Meaning |
|---|---|
| `200 {"status":"ok"}` | The server runs, the schema is up to date and the database answers |
| `503 {"status":"unavailable"}` | It does not. The answer never says why. It takes 3 seconds at most |

The reason is one code in the server log, after `health check failed:`.

| Code | Look at |
|---|---|
| `ENOTFOUND`, `ECONNREFUSED`, `TIMEOUT` | Is the database running? |
| `28P01` | Wrong database password |
| `NO_DATABASE_URL` | `DATABASE_URL` is empty |
| `NOT_READY` | The database has no LingOS content |
| Another five-character code | Usually a failed schema change. The code is from PostgreSQL |

## First deploy of the test server

Needs approval first: the account, the monthly cost and the deploy itself.

1. Create the Railway account on the Hobby plan and connect GitHub to this repository only. Set an email alert and a hard limit under Usage. At the hard limit Railway turns the servers off.
2. Pick the region in the account settings. Moving a database later means a pause.
3. Make a password hash and access key for this server. This does not touch the ones on your computer:

   ```bash
   D="$(mktemp -d)" && mkdir "$D/scripts" && cp apps/web/scripts/set-password.mjs "$D/scripts/" && node "$D/scripts/set-password.mjs" && open -t "$D/.env.local"
   ```

   The command says `apps/web/.env.local`, but the file is the one that opens. Save both values in the password manager, then delete the file.

4. From the main folder of the repository, make the project and an environment named `test`. The empty `production` environment that Railway adds stays empty.

   ```bash
   npm ci --prefix .railway && railway login && railway init --name lingos && railway environment new test && railway environment test
   ```

5. Look at the plan. It must say it adds `postgres` and `web`, and destroys nothing.

   ```bash
   railway config plan
   ```

6. **This starts the servers and the cost:**

   ```bash
   railway config apply
   ```

7. In Railway, open `web`, Variables. Add the values from step 3 and the contact address, seal the secrets, and deploy the change.
8. Turn on backups. On the Hobby plan they are off at the start.

   ```bash
   railway postgres pitr schedule set --daily --weekly --monthly --service postgres --environment test
   ```

9. Make a Railway address with `railway domain --service web`, or use your own (below). Until then the server has no public address.
10. Check it, with your address in the first part:

    ```bash
    HOST="your-test-address.up.railway.app"; curl -i "https://$HOST/api/health"; curl -s "https://$HOST/api/content" | head -c 200
    ```

    Then open `/admin`, sign in, change one draft and read it back. Do a restore rehearsal (below) before you call the server ready.

For your own address, give the full name for **both** commands, every time. Without it the plan removes the address.

```bash
export LINGOS_APP_DOMAIN="app.example.com"; railway config plan && railway config apply
```

Railway then shows the DNS record to add.

## Every deploy

A push to `main` deploys to the test server when the GitHub checks pass. The new version opens the database, applies new schema changes and must answer `ok` within 120 seconds. Until then the old version serves. If a schema change fails, all of it is undone and the old version stays.

Rules for schema changes:

1. Back up first.
2. Only add. The old version runs beside the new one for a moment, and must still work after a rollback. Remove a column at least one release after the last code that uses it.
3. Never edit a shipped change.
4. Try it on a restored copy when it touches many rows.

## Back up

Railway's own copies are kept 6 days (daily), 27 (weekly) and 89 (monthly). They live in the same project, and wiping the volume deletes them. So also keep a file outside Railway: once a week, and before a schema change.

A backup file holds encrypted AI keys, admin sessions and usage counts. Keep it private and encrypted. It holds no learner text.

On your computer, for the Compose database:

```bash
node scripts/db.mjs backup
```

For Railway, open a tunnel in one terminal and leave it open. The database needs no public address.

```bash
railway connect postgres --environment test --tunnel-only
```

In a second terminal, paste the address it shows. It is not printed or saved in the shell history.

```bash
read -rs DATABASE_URL && export DATABASE_URL && node scripts/db.mjs backup; unset DATABASE_URL
```

The file goes to `~/lingos-backups`, readable only by you. Change the folder with `LINGOS_BACKUP_DIR`.

## Restore

A restore goes into a new database, so the present one stays as it is until you decide. For Railway, open the tunnel and set `DATABASE_URL` as above, and `unset` it at the end.

1. Put the file into a new database. It prints the rows and a fingerprint of each table.

   ```bash
   FILE="$HOME/lingos-backups/the-file.dump"; node scripts/db.mjs restore "$FILE" lingos_restored
   ```

2. Compare with the present one:

   ```bash
   node scripts/db.mjs show
   ```

3. Make it the live one. Open connections are cut for about a second.

   ```bash
   node scripts/db.mjs swap lingos_restored
   ```

4. Restart the server, so it applies any schema change newer than the backup. Compose: `docker compose restart web`. Railway: `railway restart --service web --environment test`.
5. Check `/api/health`, `/api/content` and `/admin/ai`. If the AI keys are shown as lost, `LINGOS_ACCESS_KEY` is not the one from the time of the backup.

The old database is kept as `<name>_before_<time>`. To go back, `swap` to that name and restart. Delete it by hand when you are sure.

To rehearse, stop after step 2, then delete the new database.

If the whole Railway database is gone, use its Backups tab first: "Restore into new service" leaves the original alone.

## Roll back a bad version

1. In Railway: `web`, Deployments, the last good one, Rollback. It brings back the old image **and the old settings**, so check `LINGOS_ACCESS_KEY` if you changed it since. The Hobby plan keeps old images for 72 hours. After that, revert the commit on `main`.
2. Check `/api/health`.
3. Revert the commit on `main` too, or the next push brings the fault back.

The schema is not rolled back. Old code works with a newer schema as long as changes only add. Restore a backup only when data is damaged: changes made since the backup are lost.

## When it is down

1. `curl -i https://<address>/api/health`. `503`: read the code in the `web` log. No answer: look at the deploy list, the usage limit and status.railway.com.
2. Did it start with a deploy? Roll back first, look for the cause after.
3. Database down: restart `postgres`. The server recovers by itself.

Phones and browsers keep working with the content they already have.

## Before a live server

Not covered by this setup yet: an own environment in `.railway/railway.ts`, the admin panel on its own address, an uptime check with an alert, a content security policy, and a time limit for `ai_usage`.

## The Dockerfile and new workspaces

- A workspace that the server does not import, such as `apps/site`, needs no line in the `Dockerfile`. This was tried with a stand-in `apps/site`: the image builds. The website is its own service and its source does not belong in this image.
- A package that `apps/web` imports needs two lines, one for its `package.json` before `npm ci` and one for its source after it. Add its folder to `watchPatterns` in `.railway/railway.ts` too.

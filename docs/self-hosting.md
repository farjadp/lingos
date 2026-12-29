# Run your own LingOS server

This is the optional home server: the web app, the shared content and its admin panel, on a computer you have. There is no shared LingOS server, and everything here is free.

**Keep it at home. Do not open the admin panel to the internet.**

You need [Docker](https://docs.docker.com/get-started/get-docker/), Git, and Node.js 20 or newer for updates and backups.

## Start

1. Get the code:

   ```bash
   git clone https://github.com/farjadp/lingos.git && cd lingos
   ```

2. Decide who can reach it. Without this step, everyone on your home network can open the app, the admin sign-in page and the published content. The connection is plain http, so use this only on a network you trust. You need it open for `npm run phone`, which also needs `npm install` once.

   To keep it on this computer only, which is also right for a rented server:

   ```bash
   echo "LINGOS_BIND=127.0.0.1" >> .env
   ```

3. Set the admin password:

   ```bash
   docker compose run --rm password
   ```

4. Start:

   ```bash
   docker compose up -d --build --wait
   ```

Open http://localhost:3000. The admin panel is at http://localhost:3000/admin. The tables and the first content are made for you, and LingOS starts again with Docker.

- Port 3000 is busy: add `LINGOS_PORT=3100` to `.env` and do step 4 again.
- A second copy on the same computer: add another name, such as `COMPOSE_PROJECT_NAME=lingos2`, and another port to its `.env` **before** step 3. Without it both copies use the same database.
- "Permission denied" for `apps/web/.env.local` on Linux: an older version made the file as root, or you cloned with `sudo`, so the folder is root's. In the `lingos` folder: `sudo chown -R "$USER" .`

Your cards and answers are in your browser or phone, not on the server. Save them with a backup file from Settings. The rest of this page is about the server's content and settings.

## Settings

They are in `apps/web/.env.local`, which Git ignores. The password command makes the first two. After a change, run `docker compose up -d`. A restart alone does not read them.

| Name | Use |
|---|---|
| `ADMIN_PASSWORD_HASH` | Opens `/admin`. Without it the panel stays closed |
| `LINGOS_ACCESS_KEY` | Lets your apps use the server's AI, and opens the AI keys saved in the database. **Keep a copy in a password manager.** If it is lost, enter the AI keys again |
| `LINGOS_CONTACT_EMAIL`, `LINGOS_OPERATOR_NAME` | Shown on `/privacy` and `/support`. Only matters if other people use your copy |
| `OPENAI_API_KEY`, `GEMINI_API_KEY`, `ANTHROPIC_API_KEY` | Optional. `/admin/ai` is easier |

`LINGOS_BIND`, `LINGOS_PORT` and `COMPOSE_PROJECT_NAME` are for Compose. They go in `.env`, next to `compose.yaml`.

## Is it working?

```bash
curl -i http://localhost:3000/api/health
```

`200` with `{"status":"ok"}`: the server and the database work. `503`: they do not. The reason is a code in the log:

```bash
docker compose logs --tail 50 web
```

| After `health check failed:` | Meaning |
|---|---|
| `ENOTFOUND`, `ECONNREFUSED`, `TIMEOUT` | The database is not running. Try `docker compose up -d` |
| `NO_DATABASE_URL` | The image runs without `DATABASE_URL` |
| `NOT_READY` | The database has no LingOS content |
| Another code | From PostgreSQL. After an update, usually a failed change to the tables |

## Update

If `scripts/update.mjs` is not there yet, run `git pull` once first. Do not start LingOS in between: the script then still finds the version that is running, so you can go back to it.

```bash
node scripts/update.mjs
```

It saves a backup, gets the newest version and starts it. Changes to the tables are applied at the start. If one fails, all of them are undone and your data stays as it was.

If the new version does not work, go back to the last one that did:

```bash
node scripts/update.mjs back
```

Tables are not changed back. The older version works with them, because updates only add. The next update brings you to the newest version again.

## Back up

```bash
node scripts/db.mjs backup
```

This saves a file in `~/lingos-backups`, readable only by you. Copy it to another disk too. It has your content, admin sessions and encrypted AI keys, so keep it private.

`docker compose down` keeps the database. **`docker compose down -v` deletes it.**

## Restore a backup

A restore never writes over your present data. It fills a new database, and you decide when to change over.

1. Put the file into a new database. You see the number of rows in each table.

   ```bash
   node scripts/db.mjs restore ~/lingos-backups/your-file.dump lingos_restored
   ```

2. To compare with the present one: `node scripts/db.mjs show`
3. Change over, and restart:

   ```bash
   node scripts/db.mjs swap lingos_restored && docker compose restart web
   ```

The old database is kept as `lingos_before_` and the time. To undo, `swap` to that name and restart. When you are sure, delete it to free the space:

```bash
docker compose exec db dropdb -U postgres lingos_before_the_time
```

Try steps 1 and 2 once now, so you know your backup is good.

## Optional: a public address

Skip this unless you need the web app away from home. It needs a server on the internet, a domain that points to it, and [Caddy](https://caddyserver.com/docs/install), which gets the https certificate for you.

1. `LINGOS_BIND=127.0.0.1` must be in `.env` **before the first start**. Docker opens its ports past the usual firewall, so without it the app is on the internet over plain http.
2. In `/etc/caddy/Caddyfile`, with your own name. The first line keeps the admin panel closed:

   ```
   lingos.example.com {
       @admin expression path('/admin', '/admin/*') || header({'Next-Action': '*'})
       respond @admin 404
       reverse_proxy 127.0.0.1:3000
   }
   ```

3. Add `LINGOS_PROXY_HOPS=1` to `apps/web/.env.local`. It says that one proxy, Caddy, is yours, so LingOS counts a visitor by the address Caddy saw and not by one the visitor made up. Leave it out without Caddy.
4. Start both with the new settings: `docker compose up -d` in the `lingos` folder, then `sudo systemctl reload caddy`

For the admin panel, make a tunnel from your own computer, then open http://localhost:3000/admin:

```bash
ssh -N -L 3000:127.0.0.1:3000 you@lingos.example.com
```

Anyone can read the published content at `/api/content`. Drafts are not in it. The browser ties your cards to the address, so choose it before you start to learn.

## Your own PostgreSQL

Without Compose, set `DATABASE_URL` for the server. The image needs it, because a container's own disk is not kept. Set it in the shell too before you use `scripts/db.mjs`. The database user must be allowed to create and rename databases.

The database in `compose.yaml` has no password. That is safe because it has no open port, so do not add one.

## Without a server

`npm run build` makes the learner app alone, as plain files in `apps/web/build/out`: no server, database or admin panel. It works offline after the first visit. How to host it: [apps/web/static](../apps/web/static/README.md).

The server is a different build. Docker makes it by itself. Without Docker, use `npm run build:server` and then `npm start`. Until December 2026 that command was `npm run build`, so change it in your own scripts: with the old name, `npm start` runs the version you built before.

## For contributors

- Changes to the tables only add. Remove a column at least one release after the last code that uses it, or going back stops working.
- A workspace that `apps/web` does not import needs no line in the `Dockerfile`. A package it does import needs two: its `package.json` before `npm ci`, its source after.

# Run your own LingOS

LingOS has no shared public server. You run your own copy, on your computer or on a server you have. Everything here is free.

You need [Docker](https://docs.docker.com/get-started/get-docker/) and Git. Backups also need Node.js 20 or newer.

## Start

```bash
git clone https://github.com/farjadp/lingos.git && cd lingos
```

```bash
docker compose run --rm password
```

```bash
docker compose up -d --build --wait
```

Open http://localhost:3000. The admin panel is at http://localhost:3000/admin. The tables and the first content are made for you, and LingOS starts again with Docker.

If port 3000 is busy, put `LINGOS_PORT=3100` in a file named `.env` next to `compose.yaml` and run the last command again.

Your cards and answers are in your browser or phone, not on the server. Save them with a backup file from Settings. The rest of this page is about the server's content and settings.

## On a server, with your own address

The database in `compose.yaml` has no password. That is safe because it has no open port, so do not add one.

Only an https address lets browsers use the microphone, and it protects the admin password. With a domain that points to your server, [Caddy](https://caddyserver.com/docs/install) gets the certificate for you:

1. In `.env`, put `LINGOS_PORT=127.0.0.1:3000`, so the app is reachable only through Caddy. Run `docker compose up -d` again.
2. In `/etc/caddy/Caddyfile`, with your own name:

   ```
   lingos.example.com {
       reverse_proxy 127.0.0.1:3000
   }
   ```

3. `sudo systemctl reload caddy`

Choose the address before you start to learn. The browser ties your cards to it.

## Settings

They are in `apps/web/.env.local`, which Git ignores. The password command makes the first two.

| Name | Use |
|---|---|
| `ADMIN_PASSWORD_HASH` | Opens `/admin`. Without it the panel stays closed |
| `LINGOS_ACCESS_KEY` | Lets your apps use the server's AI, and opens the AI keys saved in the database. **Keep a copy in a password manager.** If it is lost, enter the AI keys again |
| `LINGOS_CONTACT_EMAIL`, `LINGOS_OPERATOR_NAME` | Shown on `/privacy` and `/support`. Only matters if other people use your copy |
| `OPENAI_API_KEY`, `GEMINI_API_KEY`, `ANTHROPIC_API_KEY` | Optional. `/admin/ai` is easier |

To use your own PostgreSQL without Compose, set `DATABASE_URL` too. The image needs it: a container's own disk is not kept.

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

## Back up

```bash
node scripts/db.mjs backup
```

This saves a file in `~/lingos-backups`, readable only by you. Copy it to another disk too. It has your content, admin sessions and encrypted AI keys, so keep it private.

## Update

```bash
node scripts/db.mjs backup && git rev-parse HEAD > ~/lingos-backups/last-version && git pull && docker compose up -d --build --wait
```

New changes to the tables are applied at the start. If one fails, all changes from that update are undone, your data stays as it was, and the health check says `503`.

## Go back to the version before

```bash
git checkout "$(cat ~/lingos-backups/last-version)" && docker compose up -d --build --wait
```

Tables are not changed back. The older version works with them, because updates only add. Return to the newest version with `git checkout main`.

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

The old database is kept as `lingos_before_` and the time. To undo, `swap` to that name and restart. Try steps 1 and 2 once now, so you know your backup is good.

For your own PostgreSQL, set `DATABASE_URL` in the shell before these commands.

## For contributors

- Changes to the tables only add. Remove a column at least one release after the last code that uses it, or going back stops working.
- A workspace that `apps/web` does not import needs no line in the `Dockerfile`. A package it does import needs two: its `package.json` before `npm ci`, its source after.

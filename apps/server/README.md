# LingOS sync server

A small server for one person, in their own Cloudflare account. It holds locked packages from their devices and the web app as plain files. It cannot read the packages.

The contract is in `packages/core/src/sync-box/api.ts`. Settings are in `wrangler.jsonc` in the root.

## Settings

- `SETUP_CODE` (secret): the code that the LingOS app makes. Any other text, and the example code in this repository, keeps the server closed.
- `MAX_BYTES`: where the server stops by itself. 900 MB without a setting, and never more than 950 MB. Cloudflare's free plan allows 1 GB for one Durable Object and 5 GB for the whole account.

## Before you put it online

- **Choose a name for the Worker that is hard to guess**, such as `lingos-` and eight random letters. Cloudflare's button shows the field "Worker name" on its setup page. Change `lingos-add-random-letters` there. From a terminal, change `name` in `wrangler.jsonc`. Cloudflare's free plan has 100,000 requests a day for the whole account. A stranger who knows the address can use them up. Then every Worker in the account stops until midnight UTC. Nothing is lost and there is no bill, and practice goes on without the server.
- If other Workers in your account matter, use a separate Cloudflare account for this one.

## Changing the database

The tables are in `src/schema.ts`. The first entry was still edited while nobody had installed this server. **From the first real installation on, never change an entry: only add one at the end.** An installed server runs only the entries it has not seen.

Never deploy this server over one of the trial Workers. Their storage has another layout.

## Tests

`npm run test:worker -w apps/server` starts the server in Cloudflare's own runtime on this computer. It needs Node 22.19 or newer, and no Cloudflare account. `npm test` in the root does not include it.

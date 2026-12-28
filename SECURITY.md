# Security

## Report a problem

**Please do not open a public issue, discussion or pull request for a security problem.**

Report it privately on GitHub: open the [Security tab](https://github.com/farjadp/lingos/security) of this repository and choose **Report a vulnerability**. Only you and the owner can read the report.

If you do not see that button, private reporting is not switched on yet. Then open an issue that says only "I have a security report" and nothing about the problem. The owner will switch it on.

Helpful things to write:

- what someone could do with the problem
- the steps to repeat it, on your own copy
- the commit or version, and how you run LingOS (Docker, Node.js, phone)

Never put real keys, passwords or personal data in a report. One person keeps this project in their free time, so there is no fixed answer time and no reward.

## Which version

Only the newest state of `main` gets fixes. There are no releases yet.

## How LingOS is meant to run

One person runs a server for themselves, on their own computer or home network. The admin panel must not be open to the internet. [Self-hosting](docs/self-hosting.md) shows how to keep it closed, also with a public address.

Known and on purpose:

- `/api/content` is public. It holds only published content, never drafts or personal data.
- The home server uses plain `http`. Use it only on a network you trust.
- The backup file of the app has no password.
- The database in `compose.yaml` has no password, because it has no open port.

Test only your own copy. Never test on a server that belongs to someone else.

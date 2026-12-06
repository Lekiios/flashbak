# Flashbak

A disposable camera for one party, in the browser. Guests open a link, shoot a
limited roll with no preview, and the album is revealed the next morning.

- No app to install: a camera built into the page, on any recent iPhone or Android.
- Rolls of 10–15 shots per guest, 20 for the birthday person, for up to 20 guests.
- Photos are queued on the phone and uploaded when the network allows.
- Self-hosted on a Raspberry Pi 3 at home. Zero running cost, nothing in the cloud.

The interface is in French.

## Stack

- [Alepha](https://alepha.dev) 0.41: full-stack TypeScript, React, SQLite through `node:sqlite`.
- [Alepha Bay](https://alepha.dev/bay) on the Pi: runs the app in Docker, with TLS from Let's Encrypt.
- Photos, database and album zip stay on the Pi's USB key.

## Getting started

Requires Node 26 and yarn (the project pins yarn 4 through `packageManager`).

```bash
nvm use 26
yarn install
cp .env.example .env   # then fill in APP_SECRET and ADMIN_TOKEN
yarn dev
```

| Command                                         | What it does                                                                 |
| ----------------------------------------------- | ---------------------------------------------------------------------------- |
| `yarn dev`                                      | Run the app locally with hot reload                                          |
| `yarn verify`                                   | Lint, conventions, typecheck, tests, migration check and build: what CI runs |
| `yarn test`                                     | Tests only                                                                   |
| `yarn build`                                    | Production build in `dist/`                                                  |
| `npx alepha db migrations create --name <name>` | New migration after an entity change                                         |
| `npx alepha deploy --env production`            | Build and deploy to the Pi through Bay                                       |
| `yarn backup`                                   | Copy production photos and database from the Pi to `~/flashbak-backup`       |
| `yarn backup:purge`                             | Delete that copy once the retention is over (asks first)                     |

Alepha's documentation for the installed version is offline: `npx alepha docs`.

## Branches and deploys

| Branch                       | Checks        | Deploys to                                                                 |
| ---------------------------- | ------------- | -------------------------------------------------------------------------- |
| `main`                       | `yarn verify` | production, `https://elsl-server.freeboxos.fr` (automatic after the party) |
| `develop`                    | `yarn verify` | nothing (dev environment shelved)                                          |
| anything else, pull requests | `yarn verify` | nothing                                                                    |

Feature branches start from `develop`; a release is a merge of `develop` into
`main` (see [docs/git-flow.md](docs/git-flow.md)). CI runs on GitHub Actions;
automatic deploys from `main` come after the party (decision D-010). Until then, deploys run from a
laptop with `npx alepha deploy --env production`.

## Docs

- [docs/pi-setup.md](docs/pi-setup.md): setting up the Pi, Bay, the Freebox and the first deploy.
- [docs/git-flow.md](docs/git-flow.md): branches, releases, hotfixes and branch protection.
- [CHANGELOG.md](CHANGELOG.md): what changed, release by release.
- Planning (spec, decisions, epics and quests) lives in the Lore project `flashbak`.

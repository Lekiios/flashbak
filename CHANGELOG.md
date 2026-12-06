# Changelog

All notable changes to Flashbak are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- Alepha 0.41 project (React, SQLite), Node 26, yarn 4.
- Bay deploy configuration for the Raspberry Pi (`production` environment on
  `elsl-server.freeboxos.fr`).
- Infrastructure spike endpoints under `/api/spike/*`, behind an `X-Spike-Token`
  header: upload a JPEG, count stored photos, send a test email. To be removed
  once the dry run passes.
- SMTP email, enabled only when `EMAIL_HOST` is set.
- Initial database migrations (SQLite and Postgres folders, as Alepha requires).
- Raspberry Pi, Bay and Freebox setup guide in `docs/pi-setup.md`.
- README and this changelog.
- `yarn backup`: copies production photos and the database from the Pi to the laptop.
- Zip spike under `/api/spike/zip`: builds a STORED zip with Alepha's `ZipArchive` and serves it with HTTP Range, ETag and `If-Range`, since Alepha's own downloads can't resume.
- `@types/node` as a dev dependency: the app only runs on Node.
- GitHub Actions CI: `yarn verify` on every push and pull request, Node 26, yarn cache.
- Git flow guide in `docs/git-flow.md`.

### Removed

- The scaffold's hello-world endpoint and welcome page.

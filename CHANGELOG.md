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

### Removed

- The scaffold's hello-world endpoint and welcome page.

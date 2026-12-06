# Git flow

Decision D-010 (Lore folio F12). CI runs `yarn verify` on every push and every
pull request ([.github/workflows/ci.yml](../.github/workflows/ci.yml)). Nothing
deploys automatically yet: until the party, deploys run from the laptop with
`npx alepha deploy --env production`.

## Branches

| Branch                                 | Role                            | Changes through                                                   |
| -------------------------------------- | ------------------------------- | ----------------------------------------------------------------- |
| `main`                                 | Production: what runs on the Pi | Pull request from `develop` (release) or from a `hotfix/*` branch |
| `develop`                              | Integration: the next release   | Pull request from a work branch                                   |
| `feat/*`, `fix/*`, `chore/*`, `docs/*` | One change each                 | Pushed freely; CI runs on every push                              |
| `hotfix/*`                             | An urgent fix to production     | Branched from `main`                                              |

`develop` is tested but never deployed: the dev environment is shelved (Q39).

## Day to day

1. Branch from `develop`: `git switch develop && git pull && git switch -c feat/camera-shutter`.
2. Push and open a pull request into `develop`. CI must pass.
3. Review, then merge (squash, one line message: `feat(camera): …`).

## Release

1. Open a pull request from `develop` into `main`. CI must pass.
2. Merge it (merge commit, so `main` and `develop` keep the same history).
3. Deploy from the laptop on `main`: `npx alepha deploy --env production`.
4. Add the version and date to [CHANGELOG.md](../CHANGELOG.md) under a new heading.

## Hotfix

1. Branch from `main`: `git switch -c hotfix/<what> main`.
2. Pull request into `main`, merge, deploy.
3. Merge `main` back into `develop`, so the fix is not lost at the next release.

## Freeze around the party

From the dry run until 24 h after the reveal, nothing but a hotfix is merged into
`main`, and nothing is deployed except that hotfix.

## Branch protection (GitHub, done by hand)

In the repository: **Settings → Rules → Rulesets → New branch ruleset**.

- Name `protected`, enforcement **Active**.
- Target branches: add `main` and `develop` (_Include by pattern_).
- Rules:
  - **Restrict deletions** and **Block force pushes**.
  - **Require a pull request before merging**, 0 approvals (you are the only
    reviewer; GitHub doesn't let you approve your own pull request).
  - **Require status checks to pass**, add the check `verify` (it appears in the
    list after CI has run once), and tick _Require branches to be up to date_.
- Bypass list: leave empty, or add yourself to keep an escape hatch for an
  emergency.

The `develop` branch is created once from `main`:

```bash
git switch main && git pull && git switch -c develop && git push -u origin develop
```

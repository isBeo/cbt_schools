# Releasing

Versions follow [Semantic Versioning](https://semver.org/) and are tagged in git as
`vMAJOR.MINOR.PATCH` (for example `v1.1.0`). The repository root contains the
`cbt_tired/` app folder; the tag applies to the whole repository.

## Choosing the next version

| Change | Bump | Example |
|---|---|---|
| Security fix or bug fix, nothing new | PATCH | 1.0.0 → 1.0.1 |
| New feature that does not break anything | MINOR | 1.0.1 → 1.1.0 |
| Breaking change (removed feature, incompatible data change, changed URLs) | MAJOR | 1.1.0 → 2.0.0 |

While building a release, use pre-release versions: `1.1.0-beta.1`, then
`1.1.0-rc.1`, then `1.1.0`.

## One-time setup: tag the baseline

`1.0.0` is the version of the application at the "v1 close" commit. Tag it once,
on that commit, from the repository root:

```bash
git tag -a v1.0.0 c9db2a6 -m "v1.0.0: baseline release"
git push origin v1.0.0
```

## Cutting a release

Run these from the repository root, on `main`, with a clean working tree.

1. Make sure everything is merged and the checks pass:
   ```bash
   cd cbt_tired
   pnpm typecheck
   pnpm lint
   cd ..
   ```
2. In `cbt_tired/CHANGELOG.md`, rename `## [Unreleased]` to the new version and
   date (for example `## [1.1.0] - 2027-01-15`), add a fresh empty
   `## [Unreleased]` above it, and update the compare links at the bottom.
3. Set the same version in `cbt_tired/package.json` (`"version": "1.1.0"`).
4. Commit, tag and push:
   ```bash
   git add cbt_tired/package.json cbt_tired/CHANGELOG.md
   git commit -m "Release v1.1.0"
   git tag -a v1.1.0 -m "v1.1.0"
   git push origin main
   git push origin v1.1.0
   ```
5. Optionally create a GitHub Release from the tag and paste in the changelog
   section for that version.

## Patch releases for urgent fixes

Do not wait for the next feature release. Fix on a branch, merge, then follow the
steps above with the PATCH number (for example `v1.0.1`).

## Database changes

If a release includes a Prisma migration, say so in the changelog entry under
**Changed** or **Added**, and run `prisma migrate deploy` before starting the new
version. Never edit a migration that has already been released.

## Undoing a bad tag

If a tag was created locally by mistake and not pushed:

```bash
git tag -d v1.1.0
```

If it was already pushed, tell the team first, then:

```bash
git push origin --delete v1.1.0
git tag -d v1.1.0
```

Prefer releasing a new patch version over moving or reusing a published tag.

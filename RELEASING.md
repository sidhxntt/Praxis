# Releasing Praxis

The CLI is published to the public npm registry as **`praxiflow`** (<https://www.npmjs.com/package/praxiflow>). Two tag namespaces drive two workflows:

| Tag | Workflow | Result |
| --- | --- | --- |
| `cli-vX.Y.Z` | [`.github/workflows/publish-cli.yml`](.github/workflows/publish-cli.yml) | Checks that the tag matches `cli/package.json`, runs the full CLI check, publishes `praxiflow@X.Y.Z` to registry.npmjs.org with the `NPM_TOKEN` repository secret, then creates the GitHub Release `cli-vX.Y.Z`. |
| `vX.Y.Z` | [`.github/workflows/release.yml`](.github/workflows/release.yml) | Checks that the tag matches the root `package.json` and creates the repository-wide GitHub Release `Praxis vX.Y.Z`. Publishes nothing. |

Both `package.json` files carry the same version, so one release uses both tags with the same number.

## What `publish-cli.yml` does

1. Checks out the tagged commit and sets up Node 22 with `registry-url: https://registry.npmjs.org`.
2. `npm ci`, then installs Playwright's Chromium (the UI checks render the heroes).
3. On a tag push, fails unless the tag is exactly `cli-v` followed by `cli/package.json`'s version. A tag for any other version stops here, before anything is published.
4. `npm --workspace cli run check`: `ui:images`, `ui:verify`, `ui:gallery`, the Vitest suite and the build.
5. `npm publish --access public --ignore-scripts` from `cli/`, authenticated by `NODE_AUTH_TOKEN: ${{ secrets.NPM_TOKEN }}`. `--ignore-scripts` skips `prepublishOnly`, because step 4 already ran the same check.
6. `gh release create cli-vX.Y.Z --generate-notes`.

`NPM_TOKEN` must be an npm automation (or granular publish) token for an account that owns `praxiflow`. The workflow also has a manual **Run workflow** button (`workflow_dispatch`). A manual run publishes whatever version `cli/package.json` holds on the chosen branch, **without** the tag check and without a GitHub Release, so use tags for releases.

## Before the 2.0 release: re-enable CI

During the 2.0 work (from 21 December 2026) every GitHub Actions workflow in the repository was disabled and `main`'s required status checks were removed, so slices could merge quickly; each slice was verified locally instead. `publish-cli.yml` and `release.yml` are among the disabled workflows, so a tag push publishes nothing until they are enabled again. Before releasing 2.0.0:

1. Enable every workflow again (`gh workflow enable <file>` for `ci.yml`, `flow-output.yml`, `generated-runtime.yml`, `heroes-browser.yml`, `publish-cli.yml`, `release.yml`, `secret-scan.yml`, `ui-matrix.yml` and `wiki.yml`; check `eval.yml`, which was added during 2.0 and runs only on manual dispatch, with `gh workflow list`).
2. Restore `main`'s required status checks from the backup the owner kept (strict, the nine checks, `enforce_admins`), with `gh api -X PATCH repos/sidhxntt/Praxis/branches/main/protection/required_status_checks`.
3. Push the merged `feat/praxis-2` to a pull request against `main` and let every check pass there, including `generated-runtime.yml`'s extended tier (run it by hand: `gh workflow run generated-runtime.yml`), before merging.
4. Release from `main` with the checklist below. If `publish-cli.yml` is still disabled when you tag, publish by hand from the tagged commit (`npm publish --access public --ignore-scripts` in `cli/`) as for 1.4.6, and create the GitHub Releases with `gh release create`.

The 2.0.0 release also needs:

- the `Unreleased — 2.0.0` heading in [`cli/CHANGELOG.md`](cli/CHANGELOG.md) renamed to `2.0.0` with the date (its development log can stay below the curated summary);
- the release notes, drafted in [`docs/release-notes-2.0.0.md`](docs/release-notes-2.0.0.md), reviewed and used as the body of both GitHub Releases;
- the website (`web/`) deployed from the release commit, since its copy and questionnaire describe 2.0;
- the look-alike names checked: `scripts/register-lookalike-names.sh` pins `praxiflow` at `^1.4.4`, which never resolves 2.x, so `praxisflow` and `praxissflow` keep installing 1.x until the script's range is raised and the redirect packages are republished (see below).

## Release checklist

1. Merge the release changes into `main` and wait for every required check to pass. User-visible changes are listed per version in [`cli/CHANGELOG.md`](cli/CHANGELOG.md), which ships in the package; add the new version's section before tagging.
2. Confirm the root `package.json` and `cli/package.json` both contain the new version, that it is higher than the npm `latest` (`npm view praxiflow version`), and that `package-lock.json` matches (`npm ci` succeeds).
3. Build, check and pack the CLI locally:

   ```sh
   npm ci
   npm run check:cli
   npm run docs:check
   npm run web:options:check
   npm run build:web
   node cli/scripts/runtime/determinism.mjs
   npm pack --dry-run --workspace cli
   ```

4. Create annotated tags on the verified `main` commit and push them:

   ```sh
   git switch main
   git pull --ff-only
   git tag -a vX.Y.Z -m "Praxis vX.Y.Z"
   git tag -a cli-vX.Y.Z -m "Praxis CLI vX.Y.Z"
   git push origin vX.Y.Z cli-vX.Y.Z
   ```

5. Verify the workflows, the releases and the published package:

   ```sh
   gh run list --workflow publish-cli.yml
   gh run list --workflow release.yml
   gh release view cli-vX.Y.Z
   gh release view vX.Y.Z
   npm view praxiflow@X.Y.Z version dist.tarball
   npx -y praxiflow@X.Y.Z --version
   ```

## Look-alike package names

The product is Praxis, the package is `praxiflow` and the site is `praxissflow.netlify.app`. The names `praxisflow`, `praxis-flow` and `praxissflow` were unregistered on npm, so anyone could publish code under them for people who type a near spelling into `npx`.

[`scripts/register-lookalike-names.sh`](scripts/register-lookalike-names.sh) claims them. Each one is a tiny package that depends on `praxiflow` (`TARGET_RANGE`, `^1.4.4` today) and forwards its arguments to it, with a note naming the real package; after publishing, the script deprecates it so every install shows "Run: npx praxiflow". Names that already exist on npm are skipped.

npm itself refuses a new name that is too similar to an existing package (`E403 … Package name too similar to existing package`). Once `praxisflow` existed, npm refused `praxis-flow` for that reason, and it refuses it to every publisher, so the script reports such a name as safe and moves on. A rerun also deprecates a name it published earlier but did not deprecate.

Status: the script ran on 21 December 2026. `praxisflow@1.0.0` and `praxissflow@1.0.0` are on npm and deprecated with "This name only redirects to praxiflow. Run: npx praxiflow"; npm refused `praxis-flow` as too similar, so nobody can publish it. Run the script again only to claim a new look-alike name added to it.

For 2.0: the redirect packages forward to `praxiflow@^1.4.4`, which never resolves 2.x. Every install already prints "Run: npx praxiflow", so this is not urgent; to make the redirects run 2.x, raise `TARGET_RANGE` (for example to `>=1.4.4`) and publish a new version of each redirect package by hand. That is an owner decision and an npm publish, so no agent does it.

Run it once, by hand, as the owner (it is not part of any workflow):

```sh
npm login                                    # the account that owns praxiflow
scripts/register-lookalike-names.sh --dry-run
scripts/register-lookalike-names.sh
npm view praxisflow && npm view praxis-flow && npm view praxissflow
```

## Failed releases

Do not move or reuse a published tag, and do not try to republish a version: npm refuses a version number that was ever published, even after `npm unpublish`. Fix the problem, increment the patch version in both `package.json` files, merge the correction, and push new `vX.Y.Z` and `cli-vX.Y.Z` tags. GitHub's generated release notes are categorised by [`.github/release.yml`](.github/release.yml).

If step 5 published but step 6 failed, create the release by hand with `gh release create cli-vX.Y.Z --generate-notes`.

## Release history

| Version | Published | From |
| --- | --- | --- |
| 1.4.3 | npm | tag `cli-v1.4.3`, commit `a3f52c7`, not an ancestor of `main` |
| 1.4.4 | npm (6 October 2026) | tag `cli-v1.4.4`, commit `2378596`, not an ancestor of `main`; ships the 40 removed brand-named styles |
| 1.4.5 | npm `latest` (21 December 2026) | tag `cli-v1.4.5`, commit `297d65f` on `main`; the tag's workflow passed the check but npm refused `NPM_TOKEN` (`E404` on `PUT`), so it was published by hand from that commit with `npm publish --access public --ignore-scripts`. The `NPM_TOKEN` secret was updated afterwards (21 December 2026); the next tag push confirms whether npm accepts it |
| 1.4.6 | npm `latest` (21 December 2026) | tag `cli-v1.4.6` on `main`; published by hand with `npm publish --access public --ignore-scripts` while the repository's GitHub Actions were disabled for faster development (re-enable `publish-cli.yml` to publish from a tag again). Fixes the Clerk backend's missing `CLERK_PUBLISHABLE_KEY` and `propose`'s project type and name |
| 2.0.0 | not published | prepared on `feat/praxis-2`; release notes drafted in `docs/release-notes-2.0.0.md`; publish after CI is re-enabled ([Before the 2.0 release](#before-the-20-release-re-enable-ci)) |

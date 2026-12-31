# Add a Detekt scan workflow

## What
`.github/workflows/detekt-analysis.yml` runs the Detekt v1.15.0 CLI on the Kotlin sources and uploads the SARIF
result to GitHub code scanning.

## Why
PR #1 adds static analysis for the Kotlin code in `app/`.

## When it runs
By hand (`workflow_dispatch`, available once the file is on master), or when a PR to master is labelled `run-ci`
(owner rule R1). Not on pushes, merges or a schedule. To run it again on a PR, remove the label and add it again.

## Supply chain
- The release tag's commit must be `37f0a1d006977512f1f216506cd695039607c3e5`.
- The downloaded file must match `DETEKT_SHA256` before it is made executable.
- `DETEKT_SHA256` is empty for now, so the scan stops at that check and prints the file's SHA-256. Compare that value
  with a copy of the release asset obtained and checked independently, then set it.
- Actions are pinned to commits: `actions/checkout` v5.0.0 and `github/codeql-action` v4.31.5. These SHAs were written
  from memory with GitHub unreachable. Check them before merge:
  `git ls-remote https://github.com/actions/checkout 'refs/tags/v5.0.0*'` and
  `git ls-remote https://github.com/github/codeql-action 'refs/tags/v4.31.5*'`.

## Alternatives considered
- The Detekt Gradle plugin: ties analysis to the Android build and changes the build files.
- A third-party Detekt action: one more party to trust.
- No CI, run Detekt locally: findings would not show in code scanning.

## Undo
Delete `.github/workflows/detekt-analysis.yml` and this record, or revert the merge.

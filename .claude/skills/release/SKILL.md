---
name: release
description:
  Cut a Beluga GitHub release (tag, notes, version). Use after a set of PRs is merged and deployed,
  or when asked to update the Releases section.
---

# Releasing Beluga

1. Make sure `main` is green in CI and the merged PRs are deployed (Render redeploys on merge; check
   `/api/health` on the live site).
2. Pick the version with SemVer: new user-visible feature = minor (`v1.1.0`), fix only = patch
   (`v1.0.1`).
3. Tag the merge commit on `main`:
   `git tag -a v1.1.0 -m "Beluga v1.1.0" <sha> && git push origin v1.1.0`. Never move a published
   tag; publish a new version instead.
4. Write notes grouped as **New**, **Improved**, **Fixed**, each line in plain words with its PR
   number, then **Live demo** (URL + demo sign-in note) and **Proof on chain** (Preprod and Midnight
   Preview links from the README). Generate a draft with
   `gh api repos/{owner}/{repo}/releases/generate-notes -f tag_name=v1.1.0` and edit it.
5. Create the release with
   `gh api repos/{owner}/{repo}/releases -f tag_name=v1.1.0 -f name="Beluga v1.1.0" -F body=@notes.md`.
   Mark it latest.
6. Don't attach `.env`, mnemonics or keys. Screenshots go in `docs/screenshots`, linked from the
   notes.

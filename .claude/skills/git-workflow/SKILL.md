---
name: git-workflow
description:
  Branching, commits, authorship and merging for the Beluga repo. Use whenever creating a branch,
  committing, pushing, or merging.
---

# Git workflow

- `main` always runs. Never commit to it directly.
- Branch per change: `feat/`, `fix/`, `docs/`, `chore/` + short kebab name
  (`feat/brand-and-layout`). Start from the latest `main`:
  `git fetch origin && git switch -c feat/x origin/main`.
- Conventional Commits: `type(scope): summary` in the imperative, under 72 characters; body says
  why.
- Commits are authored by the human owner of the change:
  `DhanikaJ <140186007+DhanikaJ@users.noreply.github.com>`. No `Co-Authored-By` for AI tools and no
  AI footers in commits, PRs or comments.
- Stacked branches: say the merge order in each PR description; rebase the next one after a merge.
- Never commit `.env`, wallet mnemonics, `*.bundle`, `test-results/`, data folders.
  `pnpm check:secrets` guards it.
- Never force-push `main`; on your own branch use `--force-with-lease` only.
- Merge with **squash** once CI is green, then delete the branch.
- Releases: see the `release` skill.

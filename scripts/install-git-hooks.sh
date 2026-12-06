#!/bin/sh
# Installs the repository's git hooks into the shared hooks folder, so every linked worktree gets
# them, whatever branch it has checked out. Repo-local only: it never touches global git config.
# A separate clone runs this once, after `git config --local user.name/user.email`.
set -e
root=$(git rev-parse --show-toplevel)
hooks="$(git rev-parse --git-common-dir)/hooks"
mkdir -p "$hooks"
for hook in pre-commit pre-merge-commit; do
  cp "$root/scripts/git-hooks/check-identity" "$hooks/$hook"
  chmod +x "$hooks/$hook"
done
echo "installed pre-commit and pre-merge-commit into $hooks"

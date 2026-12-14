#!/usr/bin/env bash
set -euo pipefail

# Actions checks out the PR merge commit. Compare its tree with the event base.
# Keep filenames intact and never invoke a tool without targets (it would scan everything).
files=$(mktemp)
trap 'rm -f "$files"' EXIT
git diff --check "${BASE:?missing PR base}" HEAD
git diff --no-renames --name-only --diff-filter=AM -z "$BASE" HEAD > "$files"
format=()
lint=()
tests=()
while IFS= read -r -d '' file; do
  [[ -f "$file" && ! -L "$file" ]] || continue
  case "$file" in
    */nitrogen/generated/*|*/ios/*|*/android/*|*.gen.ts) continue ;;
    *.js|*.jsx|*.ts|*.tsx|*.cjs|*.mjs|*.cts|*.mts) lint+=("./$file") ;;
    *.json|*.jsonc|*.yml|*.yaml|*.md|*.css|*.html|*.toml|*.mdx) ;;
    *) continue ;;
  esac
  format+=("./$file")
  case "$file" in
    scripts/*.test.ts) tests+=("./$file") ;;
    scripts/*.ts) if [[ -f "${file%.ts}.test.ts" ]]; then tests+=("./${file%.ts}.test.ts"); fi ;;
  esac
done < "$files"

echo "Formatting ${#format[@]} paths, linting ${#lint[@]} paths."
if (( ${#format[@]} )); then bunx vp fmt --check --no-error-on-unmatched-pattern "${format[@]}"; fi
if (( ${#lint[@]} )); then bunx vp lint --deny-warnings --no-error-on-unmatched-pattern "${lint[@]}"; fi
if (( ${#tests[@]} )); then bunx vp test run "${tests[@]}"; fi

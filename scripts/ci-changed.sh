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
registry_changed=false
atlas_provider_changed=false
atlas_changed=false
while IFS= read -r -d '' file; do
  [[ -f "$file" && ! -L "$file" ]] || continue
  case "$file" in
    */nitrogen/generated/*|*/ios/*|*/android/*|*.gen.ts) continue ;;
    *.js|*.jsx|*.ts|*.tsx|*.cjs|*.mjs|*.cts|*.mts) lint+=("./$file") ;;
    *.json|*.jsonc|*.yml|*.yaml|*.md|*.css|*.html|*.toml|*.mdx) ;;
    *) continue ;;
  esac
  format+=("./$file")
  if [[ "$file" == packages/examples/atlas/* ]]; then atlas_changed=true; fi
  case "$file" in
    registry.json|registry/ai/*|registry/native/*|registry/tailwind/*|registry/stylex/*|registry/tests/*|registry/tsconfig.json) registry_changed=true ;;
    packages/examples/atlas/src/provider.ts|packages/examples/atlas/provider.test.ts) atlas_provider_changed=true ;;
    scripts/*.test.ts) tests+=("./$file") ;;
    scripts/*.ts) if [[ -f "${file%.ts}.test.ts" ]]; then tests+=("./${file%.ts}.test.ts"); fi ;;
  esac
done < "$files"

if [[ "$atlas_changed" == true && ! -f packages/examples/atlas/src/generated/registry-lab/engine.ts ]]; then bun registry/tests/stage-lab.mjs tailwind; fi
echo "Formatting ${#format[@]} paths, linting ${#lint[@]} paths."
if (( ${#format[@]} )); then bunx vp fmt --check --no-error-on-unmatched-pattern "${format[@]}"; fi
if (( ${#lint[@]} )); then bunx vp lint --deny-warnings --no-error-on-unmatched-pattern "${lint[@]}"; fi
if (( ${#tests[@]} )); then bunx vp test run "${tests[@]}"; fi

if [[ "$atlas_provider_changed" == true ]]; then bun test packages/examples/atlas/provider.test.ts; fi

if [[ "$registry_changed" == true ]]; then
  bunx tsc -p registry
  node --test registry/tests/data.test.ts registry/tests/registry.test.mjs registry/tests/ai/catalog.test.mjs
  bun test --isolate registry/tests/*.test.jsx registry/tests/ai/*.test.jsx registry/tests/reference.test.js
fi

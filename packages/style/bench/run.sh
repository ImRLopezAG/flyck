#!/bin/sh
# Runs the styling benchmark, alternating a base copy of packages/style/src ("before") with this
# checkout's ("after"), and appends results to bench/out/{build,runtime}.jsonl. Summarise with
# `bun bench/report.ts`. From packages/style:
#   git -C ../.. archive <base-ref> packages/style/src -o packages/style/bench/out/before.tar
#   mkdir -p bench/out/before && tar -xf bench/out/before.tar -C bench/out/before
#   sh bench/run.sh [rounds]
set -e
rounds=${1:-4}
out=bench/out
before="$PWD/$out/before/packages/style/src/"
for round in $(seq "$rounds"); do
  for front in tw sx; do
    BENCH_SRC="$before" BENCH_LABEL=before bun bench/build.ts "$front" 5 3 >> "$out/build.jsonl"
    BENCH_LABEL=after bun bench/build.ts "$front" 5 3 >> "$out/build.jsonl"
  done
done
for front in tw sx; do
  for label in before after; do bun bench/runtime-build.ts "$front" "$label"; done
done
for round in $(seq "$rounds"); do
  for front in tw sx; do
    for label in before after; do BENCH_LABEL=$label node --expose-gc "$out/runtime-$front-$label.mjs" > /dev/null; done
  done
done

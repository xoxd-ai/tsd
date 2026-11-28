#!/usr/bin/env bash
# Runs PHR's own i18n tests (i18n.test.ts, msg.test.ts) with PHR's i18n core
# files replaced by the shims in ./shims, which re-export @tinyland/tsd
# (TIN-8889). PHR's catalogue, msg.ts, grades.ts, Msg.svelte and the tests run
# unchanged. Nothing is written to the PHR checkout: the files come out of
# `git archive` into a temp folder. Only these two files run: PHR's other
# suites that use i18n and the PHR build stay unproven (README, Build and test).
#
#   compat/phr/run.sh <phr-repo> <ref> <built-pkg-dir> <tsd-node_modules>
#   compat/phr/run.sh ~/git/healthy-neighborhoods origin/phr/zero bazel-bin/pkg node_modules
set -euo pipefail

repo=$1 ref=$2 pkg=$(realpath "$3") deps=$(realpath "$4")
here=$(cd "$(dirname "$0")" && pwd)
work=$(mktemp -d -p "${TMPDIR:-/tmp}" tsd-phr-compat.XXXXXX)
trap 'chmod -R u+w "$work"; rm -rf "$work"' EXIT

git -C "$repo" archive "$ref" src/lib/i18n src/lib/determination/rules.ts | tar -x -C "$work"
echo "phr: $(git -C "$repo" rev-parse "$ref") ($ref)"
for f in "$here"/shims/*.ts; do
	cmp -s "$f" "$work/src/lib/i18n/$(basename "$f")" || cp "$f" "$work/src/lib/i18n/"
	echo "shim: src/lib/i18n/$(basename "$f")"
done

mkdir -p "$work/node_modules/@tinyland"
for d in svelte vitest fast-check; do ln -s "$deps/$d" "$work/node_modules/$d"; done
# A copy, not a link, so the package resolves svelte from this tree as a consumer's would.
cp -rL "$pkg" "$work/node_modules/@tinyland/tsd"
cat > "$work/package.json" <<'JSON'
{ "name": "phr-i18n-compat", "private": true, "type": "module", "imports": { "#lib/*": "./src/lib/*" } }
JSON
cat > "$work/vitest.config.mjs" <<'JS'
export default { test: { include: ['src/**/*.test.ts'], environment: 'node', testTimeout: 120000 } };
JS
cd "$work"
node node_modules/vitest/vitest.mjs run --config vitest.config.mjs --reporter=verbose

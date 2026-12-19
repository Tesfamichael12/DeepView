#!/usr/bin/env bash
# Builds the zip to upload to the Chrome Web Store or Edge Add-ons:
# dist/deepview-<version>.zip, holding only what the extension runs.
set -euo pipefail
cd "$(dirname "$0")/.."

version=$(python3 -c 'import json; print(json.load(open("manifest.json"))["version"])')
out="dist/deepview-${version}.zip"
files=(
  manifest.json background.js
  sidepanel.html sidepanel.css sidepanel.js
  permission.html permission.js
  icons/icon16.png icons/icon32.png icons/icon48.png icons/icon128.png
  lib/*.js lib/vendor mcp/server.mjs
)

for f in "${files[@]}"; do [ -e "$f" ] || { echo "missing: $f" >&2; exit 1; }; done
# A syntax error would otherwise only show once the extension is loaded.
for js in background.js permission.js sidepanel.js lib/*.js; do
  node --input-type=module --check < "$js" || { echo "syntax error in $js" >&2; exit 1; }
done

mkdir -p dist
rm -f dist/deepview-*.zip
zip -qrX "$out" "${files[@]}" -x '*.DS_Store' '*/__pycache__/*'
echo "$out ($(du -h "$out" | cut -f1))"

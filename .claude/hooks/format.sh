#!/usr/bin/env bash
set -euo pipefail

file=$(jq -r '.tool_input.file_path // empty')
[[ "$file" == *.ts ]] || exit 0
[[ -f "$file" ]] || exit 0

cd "$CLAUDE_PROJECT_DIR"
npx --no-install prettier --write "$file" >/dev/null 2>&1 || true
npx --no-install eslint --fix "$file" >&2 || exit 2

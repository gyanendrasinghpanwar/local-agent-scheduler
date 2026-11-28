#!/bin/bash
set -euo pipefail

cd "$(dirname "$0")/.."

if [[ -f .open-vsx-token ]]; then
  TOKEN_FILE=".open-vsx-token"
elif [[ -f "$HOME/.config/open-vsx-token" ]]; then
  TOKEN_FILE="$HOME/.config/open-vsx-token"
else
  echo "Save the Open VSX token in .open-vsx-token or ~/.config/open-vsx-token" >&2
  exit 1
fi

OVSX_PAT="$(tr -d '[:space:]' < "$TOKEN_FILE")"
if [[ -z "$OVSX_PAT" ]]; then
  echo "The token file is empty." >&2
  exit 1
fi

npx ovsx create-namespace gyanendrasinghpanwar -p "$OVSX_PAT" || true
npx ovsx publish -p "$OVSX_PAT"

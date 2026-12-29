#!/bin/bash
# Перевірка інтерфейсу: tools/ui.sh <chromium|webkit> [тека для знімків]
set -euo pipefail; cd "$(dirname "$0")/.."; D=${2:-$(mktemp -d)}; mkdir -p "$D"; D=$(cd "$D" && pwd); rm -rf "$D/data"
UI_DIR=$D go test -count=1 -run UIFixture . ; CGO_ENABLED=0 go build -o "$D/tt" .
node tools/claude.js 8792 & C=$!
TT_CLAUDE=http://127.0.0.1:8792 TT_ADMIN_PUBLIC=$(cat "$D/public") TT_AUTO=0 TT_NEWS=http://127.0.0.1:9 TT_HIST=http://127.0.0.1:9/ TT_GITHUB=http://127.0.0.1:9 TT_DATA=$D/data TT_PORT=8791 TT_NOOPEN=1 "$D/tt" & P=$!; trap 'kill $P $C' EXIT; sleep 2
node tools/ui.js "$1" "$D" http://localhost:8791/

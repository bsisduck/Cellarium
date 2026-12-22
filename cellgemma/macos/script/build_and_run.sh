#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
cd "$ROOT"
MODE="${1:-run}"
case "$MODE" in run|--debug|--logs|--telemetry|--verify) ;; *) echo "Usage: $0 [--debug|--logs|--telemetry|--verify]" >&2; exit 2;; esac
APP="$ROOT/cellgemma/artifacts/macos/Cellarium.app"
BINARY="$APP/Contents/MacOS/Cellarium"
# Stop only this checkout's app, not another application or local engine.
while IFS= read -r pid; do
  if [[ "$(ps -p "$pid" -o comm=)" == "$BINARY" ]]; then kill "$pid"; fi
done < <(pgrep -x Cellarium || true)
cargo build --locked --release --manifest-path cellgemma/macos/Cargo.toml
if [[ ! -x cellgemma/artifacts/engine/CellariumEngine/CellariumEngine ]]; then
  ./cellgemma/macos/script/build_engine.sh
fi
python3 cellgemma/macos/script/package.py
case "$MODE" in
  --debug) lldb -- "$BINARY" ;;
  --logs|--telemetry) open -n "$APP"; /usr/bin/log stream --info --style compact --predicate 'process == "Cellarium" OR process == "CellariumEngine"' ;;
  --verify) open -n "$APP"; sleep 2; pgrep -x Cellarium >/dev/null ;;
  *) open -n "$APP" ;;
esac

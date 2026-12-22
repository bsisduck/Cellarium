#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
cd "$ROOT"
MODE="${1:-run}"
case "$MODE" in
  run|--build|--signed-preview|--debug|--logs|--telemetry|--verify) ;;
  *) echo "Usage: $0 [--build|--signed-preview|--debug|--logs|--telemetry|--verify]" >&2; exit 2 ;;
esac
if [[ "$(uname -s)" != Darwin || "$(uname -m)" != arm64 ]] || (( $(sw_vers -productVersion | cut -d. -f1) < 27 )); then
  echo "This MLX build requires macOS 27 or later on Apple silicon. The browser example works separately." >&2
  exit 1
fi
source "$ROOT/cellgemma/macos/script/toolchain.sh"
for tool in cargo rustc uv bun swift iconutil; do
  if ! command -v "$tool" >/dev/null; then
    echo "Missing $tool. See the Mac setup section of README.md." >&2
    exit 1
  fi
done
APP="$ROOT/cellgemma/artifacts/macos/Cellarium.app"
BINARY="$APP/Contents/MacOS/Cellarium"
# Never terminate a running notebook or discard an unsaved project.
while IFS= read -r pid; do
  if [[ "$(ps -p "$pid" -o comm=)" == "$BINARY" ]]; then
    echo 'Save open projects and quit this copy of Cellarium before rebuilding.' >&2
    exit 1
  fi
done < <(pgrep -x Cellarium || true)
cargo build --locked --release --manifest-path cellgemma/macos/Cargo.toml
(cd cellgemma/web && bun install --frozen-lockfile && bun run build)
CHECK=cellgemma/artifacts/engine/offline-check.json
if [[ ! -x cellgemma/artifacts/engine/CellariumEngine/CellariumEngine || ! -f "$CHECK" ]] ||
   [[ -n "$(find cellgemma/engine cellgemma/macos/engine_entry.py cellgemma/requirements.txt \
      cellgemma/macos/script/build_engine.sh cellgemma/macos/script/verify_engine.py \
      -type f ! -name '*.pyc' -newer "$CHECK" -print -quit)" ]]; then
  ./cellgemma/macos/script/build_engine.sh
fi
PACKAGE=cellgemma/macos/script/package.py
PYTHON=cellgemma/artifacts/packaging-venv/bin/python
if [[ "$MODE" == --signed-preview ]]; then
  "$PYTHON" "$PACKAGE" --identity auto --archives
  exit
fi
"$PYTHON" "$PACKAGE"
case "$MODE" in
  --build) exit ;;
  --debug) lldb -- "$BINARY" ;;
  --logs|--telemetry) open -n "$APP"; /usr/bin/log stream --info --style compact --predicate 'process == "Cellarium" OR process == "CellariumEngine"' ;;
  --verify) open -n "$APP"; sleep 2; pgrep -x Cellarium >/dev/null ;;
  *) open -n "$APP" ;;
esac

#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
cd "$ROOT"
export HF_HUB_OFFLINE=1 HF_HUB_DISABLE_TELEMETRY=1
VENV="$ROOT/cellgemma/artifacts/packaging-venv"
if [[ ! -x "$VENV/bin/python" ]]; then uv venv "$VENV" --python 3.12; fi
uv pip install --python "$VENV/bin/python" -r cellgemma/requirements.txt 'pyinstaller==6.22.3'
"$VENV/bin/python" -m PyInstaller --noconfirm --clean --onedir --name CellariumEngine \
  --paths . --collect-all mlx --collect-all mlx_lm --collect-all transformers \
  --collect-all tokenizers --collect-all huggingface_hub --collect-all safetensors \
  --copy-metadata mlx-metal --copy-metadata numpy --collect-all truststore \
  --distpath cellgemma/artifacts/engine --workpath cellgemma/artifacts/pyinstaller-build \
  --specpath cellgemma/artifacts cellgemma/macos/engine_entry.py
"$VENV/bin/python" cellgemma/macos/script/verify_engine.py \
  cellgemma/artifacts/engine/CellariumEngine/CellariumEngine \
  --report cellgemma/artifacts/engine/offline-check.json

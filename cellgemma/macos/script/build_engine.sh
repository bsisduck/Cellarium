#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
cd "$ROOT"
VENV="$ROOT/cellgemma/artifacts/packaging-venv"
if [[ ! -x "$VENV/bin/python" ]]; then uv venv "$VENV" --python 3.12; fi
uv pip install --python "$VENV/bin/python" -r cellgemma/requirements.txt 'pyinstaller==6.22.3'
"$VENV/bin/python" -m PyInstaller --noconfirm --clean --onedir --name CellariumEngine \
  --paths . --collect-all mlx --collect-all mlx_lm --collect-all transformers \
  --collect-all tokenizers --collect-all huggingface_hub --collect-all safetensors \
  --copy-metadata mlx-metal --copy-metadata numpy --collect-all truststore \
  --distpath cellgemma/artifacts/engine --workpath cellgemma/artifacts/pyinstaller-build \
  --specpath cellgemma/artifacts cellgemma/macos/engine_entry.py

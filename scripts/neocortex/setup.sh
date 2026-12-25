#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
VENV_DIR="${ROOT_DIR}/.neocortex/venv"

echo "[neocortex] Setting up Apple Silicon MLX runtime in ${VENV_DIR}"

if command -v uv >/dev/null 2>&1; then
  UV_BIN="$(command -v uv)"
elif [ -x "${HOME}/.hermes/bin/uv" ]; then
  UV_BIN="${HOME}/.hermes/bin/uv"
elif [ -x "${HOME}/.local/bin/uv" ]; then
  UV_BIN="${HOME}/.local/bin/uv"
elif [ -x "${HOME}/.cargo/bin/uv" ]; then
  UV_BIN="${HOME}/.cargo/bin/uv"
else
  UV_BIN=""
fi

mkdir -p "${ROOT_DIR}/.neocortex/datasets" "${ROOT_DIR}/.neocortex/snapshots" "${ROOT_DIR}/.neocortex/jobs"

if [ ! -x "${VENV_DIR}/bin/python" ]; then
  if [ -n "${UV_BIN}" ]; then
    "${UV_BIN}" venv --python 3.12 "${VENV_DIR}"
  else
    python3 -m venv "${VENV_DIR}"
  fi
fi

if [ -n "${UV_BIN}" ]; then
  "${UV_BIN}" pip install --python "${VENV_DIR}/bin/python" --upgrade "mlx-lm>=0.21.0"
else
  "${VENV_DIR}/bin/pip" install --upgrade pip "mlx-lm>=0.21.0"
fi

"${VENV_DIR}/bin/python" -c "import mlx.core as mx, mlx_lm; print('[neocortex] MLX ready:', mx.default_device(), 'mlx_lm:', mlx_lm.__version__)"

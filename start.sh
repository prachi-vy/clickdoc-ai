#!/usr/bin/env bash
set -Eeuo pipefail

# Optional local API override. Set API_KEY here; never commit a real key.
API_PROVIDER="groq"
API_KEY=""

if [[ -n "$API_KEY" ]]; then
  case "$API_PROVIDER" in
    gemini)
      export LLM_PROVIDER="gemini" GEMINI_API_KEY="$API_KEY"
      ;;
    groq)
      export LLM_PROVIDER="groq" GROQ_API_KEY="$API_KEY"
      ;;
    *)
      printf 'Unsupported API_PROVIDER: %s (choose gemini or groq)\n' "$API_PROVIDER" >&2
      exit 1
      ;;
  esac
fi

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
PYTHON_BIN=""

for candidate in \
  "$SCRIPT_DIR/.venv/bin/python" \
  "$SCRIPT_DIR/venv/bin/python" \
  "$SCRIPT_DIR/../venv/bin/python" \
  "$SCRIPT_DIR/../.venv/bin/python"; do
  if [[ -x "$candidate" ]]; then
    PYTHON_BIN="$candidate"
    break
  fi
done

if [[ -z "$PYTHON_BIN" ]]; then
  PYTHON_BIN="$(command -v python3 || true)"
fi

if [[ -z "$PYTHON_BIN" ]] || ! "$PYTHON_BIN" -c 'import uvicorn' >/dev/null 2>&1; then
  printf 'Backend dependencies are missing. Activate your virtualenv and run: pip install -r "%s/requirements.txt"\n' "$SCRIPT_DIR" >&2
  exit 1
fi

if [[ ! -x "$SCRIPT_DIR/frontend/node_modules/.bin/vite" ]]; then
  printf 'Frontend dependencies are missing. Run: cd "%s/frontend" && npm install\n' "$SCRIPT_DIR" >&2
  exit 1
fi

BACKEND_PORT="${BACKEND_PORT:-8000}"
if [[ ! "$BACKEND_PORT" =~ ^[0-9]+$ ]]; then
  printf 'BACKEND_PORT must be a number.\n' >&2
  exit 1
fi

port_is_available() {
  "$PYTHON_BIN" -c 'import socket, sys; sock = socket.socket(); sock.bind(("127.0.0.1", int(sys.argv[1]))); sock.close()' "$1" >/dev/null 2>&1
}

if ! port_is_available "$BACKEND_PORT"; then
  printf 'Backend port %s is busy; searching for an available port.\n' "$BACKEND_PORT"
  BACKEND_PORT=$((BACKEND_PORT + 1))
  while ! port_is_available "$BACKEND_PORT"; do
    BACKEND_PORT=$((BACKEND_PORT + 1))
  done
fi

cleanup() {
  trap - EXIT INT TERM
  kill "$FRONTEND_PID" "$BACKEND_PID" 2>/dev/null || true
  wait "$FRONTEND_PID" "$BACKEND_PID" 2>/dev/null || true
}

trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

cd "$SCRIPT_DIR"
"$PYTHON_BIN" -m uvicorn backend.main:app --reload --host 127.0.0.1 --port "$BACKEND_PORT" &
BACKEND_PID=$!

(
  cd "$SCRIPT_DIR/frontend"
  VITE_API_URL="http://127.0.0.1:$BACKEND_PORT" npm run dev -- --host 127.0.0.1
) &
FRONTEND_PID=$!

printf 'ClickDoc is starting:\n  Frontend: http://localhost:5173\n  Backend:  http://localhost:%s/docs\nPress Ctrl+C to stop both servers.\n' "$BACKEND_PORT"

wait "$BACKEND_PID" "$FRONTEND_PID"
#!/bin/bash
# One-click dev launcher for this Super Productivity fork (macOS).
#
# Double-click this file in Finder, or run it from a terminal:
#   ./run.command
#
# What it does:
#   1. Reuses the Angular dev server on http://localhost:4200 if it is up,
#      otherwise starts it and waits until it responds.
#   2. Builds the Electron main process.
#   3. Launches the desktop app against the dev frontend, using your normal
#      Super Productivity profile.
#   4. When the app quits, stops the dev server if this script started it.
#
# Optional environment variables (advanced):
#   SP_USER_DATA_DIR=/tmp/sp-profile     use a separate Electron profile
#   SP_REMOTE_DEBUGGING_PORT=9222        open a CDP port for debugging
#
set -euo pipefail

cd "$(dirname "$0")"

FRONTEND_URL="http://localhost:4200"
FRONTEND_LOG=".tmp/run-frontend.log"
BUILD_LOG=".tmp/run-electron-build.log"
FRONTEND_PID=""
STARTED_FRONTEND=0

mkdir -p .tmp

cleanup() {
  if [[ "$STARTED_FRONTEND" == "1" ]]; then
    echo "Stopping dev server..."
    if [[ -n "$FRONTEND_PID" ]]; then
      kill "$FRONTEND_PID" 2>/dev/null || true
    fi
    # `npm run startFrontend` may leave the actual ng serve child running.
    local pids
    pids="$(lsof -ti tcp:4200 2>/dev/null || true)"
    if [[ -n "$pids" ]]; then
      # shellcheck disable=SC2086
      kill $pids 2>/dev/null || true
    fi
  fi
}
trap cleanup EXIT INT TERM

if ! command -v npm >/dev/null 2>&1; then
  echo "Error: npm was not found in PATH." >&2
  exit 1
fi

if [[ ! -d node_modules ]]; then
  echo "Error: node_modules is missing. Run 'npm install' first." >&2
  exit 1
fi

if [[ ! -x ./node_modules/.bin/electron ]]; then
  echo "Error: Electron is not installed. Run 'npm install' first." >&2
  exit 1
fi

echo "=== Super Productivity dev launcher ==="

if curl -fsS "$FRONTEND_URL" >/dev/null 2>&1; then
  echo "Frontend already running at $FRONTEND_URL — reusing it."
else
  echo "Starting frontend (Angular dev server)…"
  echo "  log: $FRONTEND_LOG"
  npm run startFrontend >"$FRONTEND_LOG" 2>&1 &
  FRONTEND_PID=$!
  STARTED_FRONTEND=1

  READY=0
  for _ in $(seq 1 180); do
    if curl -fsS "$FRONTEND_URL" >/dev/null 2>&1; then
      READY=1
      break
    fi
    if ! kill -0 "$FRONTEND_PID" 2>/dev/null; then
      break
    fi
    sleep 1
  done

  if [[ "$READY" != "1" ]]; then
    echo "Error: the frontend did not start in time." >&2
    echo "--- last lines of $FRONTEND_LOG ---" >&2
    tail -n 40 "$FRONTEND_LOG" >&2 || true
    exit 1
  fi
  echo "Frontend ready."
fi

echo "Building Electron main process…"
if ! npm run electron:build >"$BUILD_LOG" 2>&1; then
  echo "Error: electron:build failed." >&2
  echo "--- last lines of $BUILD_LOG ---" >&2
  tail -n 40 "$BUILD_LOG" >&2 || true
  exit 1
fi

ELECTRON_ARGS=(--no-sandbox --disable-http-cache --disable-features=ServiceWorker)
if [[ -n "${SP_USER_DATA_DIR:-}" ]]; then
  ELECTRON_ARGS+=("--user-data-dir=$SP_USER_DATA_DIR")
fi
if [[ -n "${SP_REMOTE_DEBUGGING_PORT:-}" ]]; then
  ELECTRON_ARGS+=("--remote-debugging-port=$SP_REMOTE_DEBUGGING_PORT")
fi

echo "Launching app…"
echo "  If an installed/dev instance is already open, quit it first so the"
echo "  single-instance lock does not bring that window forward instead."
echo

set +e
# --no-sandbox is needed in this local dev setup. Remove it if your macOS
# environment can launch Electron with the normal sandbox.
env -u ELECTRON_RUN_AS_NODE NODE_ENV=DEV ./node_modules/.bin/electron "${ELECTRON_ARGS[@]}" .
APP_EXIT=$?
set -e

echo
echo "App exited (code $APP_EXIT)."
exit "$APP_EXIT"

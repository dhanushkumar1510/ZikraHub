#!/usr/bin/env bash
# Run from the project root, with requirements-test.txt and npm dependencies installed.
# Uses an explicitly isolated, temporary SQLite DB; never connects to real TiDB.
set -eu
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT/backend"
python manage.py check --settings=config.test_settings
python manage.py makemigrations --check --dry-run --settings=config.test_settings
python manage.py test marks --settings=config.test_settings
cd "$ROOT/frontend"
npm test
npm run build
# Check that the integration-test port is free, then run the Django test server.
python - <<'PY'
import socket
with socket.socket() as sock:
    if sock.connect_ex(("127.0.0.1", 8000)) == 0:
        raise SystemExit("Port 8000 is already occupied; stop your other server before running this test.")
PY
export MM_TEST_DB="$(mktemp /tmp/zikrahub-test-XXXXXX.sqlite3)"
cd "$ROOT/backend"
python manage.py migrate --noinput --settings=config.test_settings
python manage.py runserver 127.0.0.1:8000 --noreload --settings=config.test_settings &
PID=$!
trap 'kill "$PID" 2>/dev/null || true; rm -f "$MM_TEST_DB"' EXIT
for i in $(seq 1 40); do
  if curl --noproxy '*' -fs http://127.0.0.1:8000/api/health/ >/dev/null; then break; fi
  sleep .25
done
curl --noproxy '*' -fs http://127.0.0.1:8000/api/health/
cd "$ROOT/frontend"
VITE_API_URL=http://127.0.0.1:8000/api npm run test:ui

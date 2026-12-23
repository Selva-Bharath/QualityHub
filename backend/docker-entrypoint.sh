#!/bin/sh
set -e
# Optional demo data (only inserts when qh_complaints is empty)
if [ "${SEED_DEMO:-0}" = "1" ]; then
  python seed.py
fi
exec waitress-serve --host 0.0.0.0 --port 5000 --threads 8 wsgi:app

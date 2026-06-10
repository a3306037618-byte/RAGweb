#!/usr/bin/env bash
set -e
echo "[LLM-MAS KG Platform v3] Starting..."
if [ ! -d ".venv" ]; then
  python3 -m venv .venv
fi
source .venv/bin/activate
python -m pip install --upgrade pip
pip install -r requirements.txt
python -m uvicorn app:app --host 0.0.0.0 --port 8010

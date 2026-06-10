#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"
source .venv/bin/activate
mkdir -p logs
nohup python -m uvicorn app:app --host 0.0.0.0 --port 8010 > logs/app.log 2>&1 &
echo $! > logs/app.pid
echo "已启动：http://127.0.0.1:8010  PID=$(cat logs/app.pid)"

#!/usr/bin/env bash
cd "$(dirname "$0")"
if command -v systemctl >/dev/null 2>&1 && systemctl list-unit-files | grep -q '^llm_mas_kg.service'; then
  systemctl stop llm_mas_kg || true
fi
if [ -f logs/app.pid ]; then
  kill "$(cat logs/app.pid)" 2>/dev/null || true
  rm -f logs/app.pid
fi
pkill -f "uvicorn app:app" 2>/dev/null || true
echo "已停止。"

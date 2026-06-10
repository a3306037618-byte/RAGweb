#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"
if command -v systemctl >/dev/null 2>&1 && systemctl list-unit-files | grep -q '^llm_mas_kg.service'; then
  systemctl restart llm_mas_kg
  systemctl --no-pager status llm_mas_kg || true
else
  bash stop_server.sh || true
  bash start_server.sh
fi

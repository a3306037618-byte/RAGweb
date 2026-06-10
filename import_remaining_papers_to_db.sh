#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"
source .venv/bin/activate
python scripts/batch_import_links.py --links data/remaining_links.txt --commit --extract-visuals

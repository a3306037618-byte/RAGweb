@echo off
chcp 65001 >nul
echo [LLM-MAS KG Platform v3] Starting...
if not exist .venv (
  py -3 -m venv .venv
)
call .venv\Scripts\activate
python -m pip install --upgrade pip
pip install -r requirements.txt
python -m uvicorn app:app --host 0.0.0.0 --port 8010
pause

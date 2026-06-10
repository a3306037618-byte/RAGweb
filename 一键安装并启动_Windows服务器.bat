@echo off
chcp 65001 >nul
echo [LLM-MAS KG] Windows Server 一键安装并启动...
cd /d %~dp0
if not exist .venv (
  python -m venv .venv
)
call .venv\Scripts\activate.bat
python -m pip install --upgrade pip
pip install -r requirements.txt -i https://pypi.tuna.tsinghua.edu.cn/simple
python -m uvicorn app:app --host 0.0.0.0 --port 8010
pause

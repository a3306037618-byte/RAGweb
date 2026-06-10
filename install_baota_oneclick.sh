#!/usr/bin/env bash
set -e
APP_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$APP_DIR"
echo "[LLM-MAS KG] 当前目录：$APP_DIR"

if ! command -v python3 >/dev/null 2>&1; then
  echo "未检测到 python3，尝试安装..."
  if command -v apt >/dev/null 2>&1; then
    apt update
    apt install -y python3 python3-venv python3-pip unzip curl
  elif command -v yum >/dev/null 2>&1; then
    yum install -y python3 python3-venv python3-pip unzip curl || yum install -y python3 python3-pip unzip curl
  else
    echo "无法自动安装 Python，请先在宝塔软件商店或系统中安装 Python 3.9+。"
    exit 1
  fi
fi

python3 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
pip install -r requirements.txt -i https://pypi.tuna.tsinghua.edu.cn/simple

mkdir -p data uploads uploads/visuals reports papers logs
chmod -R 755 "$APP_DIR"

cat > llm_mas_kg.service <<EOF
[Unit]
Description=LLM-MAS KG Platform
After=network.target

[Service]
Type=simple
WorkingDirectory=$APP_DIR
ExecStart=$APP_DIR/.venv/bin/python -m uvicorn app:app --host 0.0.0.0 --port 8010
Restart=always
RestartSec=5
Environment=PYTHONUNBUFFERED=1

[Install]
WantedBy=multi-user.target
EOF

if command -v systemctl >/dev/null 2>&1 && [ "$(id -u)" = "0" ]; then
  cp llm_mas_kg.service /etc/systemd/system/llm_mas_kg.service
  systemctl daemon-reload
  systemctl enable llm_mas_kg
  systemctl restart llm_mas_kg
  echo "已安装 systemd 服务：llm_mas_kg"
  systemctl --no-pager status llm_mas_kg || true
else
  nohup .venv/bin/python -m uvicorn app:app --host 0.0.0.0 --port 8010 > logs/app.log 2>&1 &
  echo $! > logs/app.pid
  echo "已用 nohup 启动，PID=$(cat logs/app.pid)"
fi

echo ""
echo "部署完成。"
echo "本机访问：http://127.0.0.1:8010"
echo "公网访问：http://你的服务器公网IP:8010"
echo "如用宝塔域名反向代理，请把目标 URL 设置为：http://127.0.0.1:8010"

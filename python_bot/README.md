# PanelWatch — 24/7 Python Telegram Free Fire Panel Monitor

Automated overnight Telegram monitoring worker built with **Python 3.11+**, **Telethon + Bot API**, **SQLite**, **APScheduler**, and **FastAPI**.

## Safety & Verification Principles
- **Never downloads or executes files**: Attachments and links pointing to `.apk`, `.xapk`, `.obb`, `.zip`, `.rar`, `.exe`, `.lua`, or `.sh` files are recorded by filename/URL metadata only and blocked from download.
- **No false "working" labels**: Claims such as "100% safe" or "working" in posts are always categorized as **Reported working (user-reported claim)** rather than verified working.
- **Authorized access only**: Only monitors groups and channels where your Telegram account or bot already has access.

## Step 1: Create Telegram Credentials
### Option A — Bot API (Morning Reports + Bot-Added Groups)
1. Message **@BotFather** on Telegram, send `/newbot`, and copy the **Bot Token**.
2. Message your new bot once and click **Start**.
3. Message **@userinfobot** to get your numeric **Chat ID**.

### Option B — Telegram User API (Monitor Groups/Channels You Joined)
1. Visit `https://my.telegram.org`, sign in, and open **API development tools**.
2. Create an application and copy `api_id` and `api_hash`.
3. Install dependencies locally and run:
   ```bash
   pip install -r requirements.txt
   python generate_session.py
   ```
4. Copy the generated `TELEGRAM_STRING_SESSION` into your cloud host's environment secrets (never commit it to Git).

## Step 2: Run Locally
```bash
cd python_bot
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# Edit .env with your credentials and generate an encryption key:
python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
python main.py
```

## Step 3: Deploy 24/7 in the Cloud (Runs Even When Your Phone Is Off)
- **Render**: Push `python_bot/` to a private Git repo, create a Blueprint using `render.yaml`, add your secret env vars, and deploy. Persistent disk `/app/data` preserves SQLite history across restarts.
- **Docker VPS (Ubuntu/Debian)**:
  ```bash
  docker compose up -d --build
  ```
  `restart: unless-stopped` automatically restarts the worker after crashes or reboots.
- **Linux systemd VPS**: Copy `panelwatch.service` to `/etc/systemd/system/`, then run:
  ```bash
  sudo systemctl daemon-reload
  sudo systemctl enable --now panelwatch
  ```

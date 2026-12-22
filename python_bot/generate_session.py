"""One-time interactive helper to generate a Telethon StringSession safely.

Run locally on your computer:
    python generate_session.py

Store the printed value in TELEGRAM_STRING_SESSION on your cloud host.
Never commit or share the session string.
"""

from __future__ import annotations

import os
from telethon.sync import TelegramClient
from telethon.sessions import StringSession


def main() -> None:
    api_id = int(input("Enter TELEGRAM_API_ID (from https://my.telegram.org): ").strip())
    api_hash = input("Enter TELEGRAM_API_HASH: ").strip()

    with TelegramClient(StringSession(), api_id, api_hash) as client:
        session_str = client.session.save()
        me = client.get_me()
        print(f"\nAuthorized as: {me.first_name} (@{me.username or 'no_username'})")
        print("Save the following value ONLY in your server environment secret TELEGRAM_STRING_SESSION:")
        print("\n" + session_str + "\n")


if __name__ == "__main__":
    os.environ.setdefault("PYTHONUNBUFFERED", "1")
    main()

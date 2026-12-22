"""Secure configuration and encryption helpers for PanelWatch."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path
from cryptography.fernet import Fernet, InvalidToken
from dotenv import load_dotenv

load_dotenv()


@dataclass(frozen=True)
class Settings:
    telegram_api_id: int
    telegram_api_hash: str
    telegram_string_session: str
    telegram_bot_token: str
    telegram_chat_id: str
    encryption_key: str
    admin_passcode: str
    db_path: Path
    timezone: str
    monitor_start_time: str
    monitor_end_time: str
    monitor_days: str
    morning_report_time: str
    poll_interval_seconds: int
    port: int


def load_settings() -> Settings:
    raw_api_id = os.getenv("TELEGRAM_API_ID", "").strip()
    api_id = int(raw_api_id) if raw_api_id.isdigit() else 0
    db_path = Path(os.getenv("PANELWATCH_DB_PATH", "./data/panelwatch.db")).resolve()
    db_path.parent.mkdir(parents=True, exist_ok=True)
    return Settings(
        telegram_api_id=api_id,
        telegram_api_hash=os.getenv("TELEGRAM_API_HASH", "").strip(),
        telegram_string_session=os.getenv("TELEGRAM_STRING_SESSION", "").strip(),
        telegram_bot_token=os.getenv("TELEGRAM_BOT_TOKEN", "").strip(),
        telegram_chat_id=os.getenv("TELEGRAM_CHAT_ID", "").strip(),
        encryption_key=os.getenv("PANELWATCH_ENCRYPTION_KEY", "").strip(),
        admin_passcode=os.getenv("PANELWATCH_ADMIN_PASSCODE", "").strip(),
        db_path=db_path,
        timezone=os.getenv("PANELWATCH_TIMEZONE", "UTC").strip() or "UTC",
        monitor_start_time=os.getenv("MONITOR_START_TIME", "23:00").strip(),
        monitor_end_time=os.getenv("MONITOR_END_TIME", "06:00").strip(),
        monitor_days=os.getenv("MONITOR_DAYS", "mon,tue,wed,thu,fri,sat,sun").strip(),
        morning_report_time=os.getenv("MORNING_REPORT_TIME", "07:30").strip(),
        poll_interval_seconds=max(15, int(os.getenv("POLL_INTERVAL_SECONDS", "45"))),
        port=int(os.getenv("PORT", "8080")),
    )


class SecretBox:
    """Encrypts sensitive tokens at rest using Fernet (AES-128-CBC + HMAC-SHA256)."""

    def __init__(self, key: str) -> None:
        self._fernet = Fernet(key.encode("utf-8")) if key else None

    @property
    def enabled(self) -> bool:
        return self._fernet is not None

    def encrypt(self, value: str) -> str:
        if not value or not self._fernet:
            return value
        return "enc:" + self._fernet.encrypt(value.encode("utf-8")).decode("utf-8")

    def decrypt(self, value: str) -> str:
        if not value or not value.startswith("enc:") or not self._fernet:
            return value
        try:
            return self._fernet.decrypt(value[4:].encode("utf-8")).decode("utf-8")
        except InvalidToken:
            return ""

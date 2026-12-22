"""Authorized Telegram integration: Telethon (user monitoring) + Bot API (notifications)."""

from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any

from telegram import Bot
from telethon import TelegramClient
from telethon.sessions import StringSession

from analyzer import analyze_message
from config import Settings
from database import Database
from reporter import chunk_message

logger = logging.getLogger("panelwatch.telegram")


class TelegramMonitor:
    def __init__(self, settings: Settings, db: Database) -> None:
        self.settings = settings
        self.db = db
        self._client: TelegramClient | None = None
        self._bot: Bot | None = (
            Bot(token=settings.telegram_bot_token) if settings.telegram_bot_token else None
        )

    @property
    def user_api_configured(self) -> bool:
        return bool(
            self.settings.telegram_api_id
            and self.settings.telegram_api_hash
            and self.settings.telegram_string_session
        )

    @property
    def bot_api_configured(self) -> bool:
        return self._bot is not None

    async def connect(self) -> None:
        if not self.user_api_configured:
            logger.warning("Telethon credentials not set; running in Bot-API notification mode only.")
            return
        if self._client and self._client.is_connected():
            return
        self._client = TelegramClient(
            StringSession(self.settings.telegram_string_session),
            self.settings.telegram_api_id,
            self.settings.telegram_api_hash,
        )
        await self._client.connect()
        if not await self._client.is_user_authorized():
            raise RuntimeError("TELEGRAM_STRING_SESSION is invalid or expired. Regenerate with generate_session.py.")
        me = await self._client.get_me()
        logger.info("Connected to Telegram API as @%s", me.username or me.id)

    async def disconnect(self) -> None:
        if self._client and self._client.is_connected():
            await self._client.disconnect()

    async def poll_authorized_sources(self) -> int:
        if not self._client or not self._client.is_connected():
            return 0
        sources = self.db.list_sources(enabled_only=True)
        saved_count = 0

        for source in sources:
            identifier = source["identifier"]
            last_id = int(source["last_message_id"] or 0)
            max_seen = last_id

            try:
                entity = await self._client.get_entity(identifier)
                messages = await self._client.get_messages(entity, limit=30, min_id=last_id)
                for msg in reversed(messages):
                    max_seen = max(max_seen, int(msg.id))
                    text = msg.message or ""
                    attachments: list[str] = []
                    if msg.file and msg.file.name:
                        attachments.append(str(msg.file.name))

                    # Safety guarantee: never call msg.download_media() for unknown APKs or files.
                    analysis = analyze_message(text, attachments)
                    if not analysis.is_relevant:
                        continue

                    dup_id = self.db.find_duplicate_id(analysis.content_hash)
                    username = getattr(entity, "username", None)
                    post_link = f"https://t.me/{username}/{msg.id}" if username else ""
                    published = (
                        msg.date.astimezone(timezone.utc).isoformat()
                        if msg.date
                        else datetime.now(timezone.utc).isoformat()
                    )

                    self.db.insert_detection(
                        {
                            "source_identifier": identifier,
                            "source_title": source["title"] or getattr(entity, "title", identifier),
                            "message_id": msg.id,
                            "post_link": post_link,
                            "published_at": published,
                            "panel_name": analysis.panel_name,
                            "version": analysis.version,
                            "status_claim": analysis.status_claim,
                            "evidence_tier": analysis.evidence_tier,
                            "risk_level": analysis.risk_level,
                            "risk_reasons": analysis.risk_reasons,
                            "links": analysis.links,
                            "blocked_files": analysis.blocked_files,
                            "content_hash": analysis.content_hash,
                            "is_duplicate": dup_id is not None,
                            "duplicate_of_id": dup_id,
                            "raw_excerpt": text,
                        }
                    )
                    saved_count += 1

                self.db.update_source_cursor(source["id"], max_seen)
            except Exception as exc:
                logger.exception("Failed polling authorized source %s: %s", identifier, exc)

        return saved_count

    async def send_report(self, body_text: str, chat_id: str | None = None) -> tuple[bool, str | None]:
        target = (chat_id or self.settings.telegram_chat_id or self.db.get_setting("chat_id")).strip()
        if not target:
            return False, "Missing TELEGRAM_CHAT_ID"

        chunks = chunk_message(body_text)
        try:
            if self._bot is not None:
                for chunk in chunks:
                    await self._bot.send_message(
                        chat_id=target,
                        text=chunk,
                        disable_web_page_preview=True,
                    )
                return True, None
            if self._client and self._client.is_connected():
                for chunk in chunks:
                    await self._client.send_message(target, chunk, link_preview=False)
                return True, None
            return False, "Neither TELEGRAM_BOT_TOKEN nor Telethon user session is configured"
        except Exception as exc:
            logger.exception("Failed sending Telegram report: %s", exc)
            return False, str(exc)

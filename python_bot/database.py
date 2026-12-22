"""Parameterized SQLite storage layer for PanelWatch Python worker."""

from __future__ import annotations

import json
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class Database:
    def __init__(self, db_path: Path) -> None:
        self.db_path = db_path
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_schema()

    @contextmanager
    def connect(self) -> Iterator[sqlite3.Connection]:
        conn = sqlite3.connect(str(self.db_path), timeout=30.0)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute("PRAGMA foreign_keys=ON;")
        try:
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    def _init_schema(self) -> None:
        with self.connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS settings (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS sources (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    identifier TEXT NOT NULL UNIQUE,
                    title TEXT NOT NULL,
                    source_type TEXT NOT NULL DEFAULT 'channel',
                    enabled INTEGER NOT NULL DEFAULT 1,
                    last_message_id INTEGER NOT NULL DEFAULT 0,
                    last_checked_at TEXT,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS detections (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    source_identifier TEXT NOT NULL,
                    source_title TEXT NOT NULL,
                    message_id TEXT NOT NULL,
                    post_link TEXT NOT NULL,
                    published_at TEXT NOT NULL,
                    panel_name TEXT NOT NULL,
                    version TEXT NOT NULL,
                    status_claim TEXT NOT NULL,
                    evidence_tier TEXT NOT NULL,
                    risk_level TEXT NOT NULL,
                    risk_reasons_json TEXT NOT NULL,
                    links_json TEXT NOT NULL,
                    blocked_files_json TEXT NOT NULL,
                    content_hash TEXT NOT NULL,
                    is_duplicate INTEGER NOT NULL DEFAULT 0,
                    duplicate_of_id INTEGER,
                    raw_excerpt TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );

                CREATE INDEX IF NOT EXISTS idx_detections_hash ON detections(content_hash);
                CREATE INDEX IF NOT EXISTS idx_detections_published ON detections(published_at);

                CREATE TABLE IF NOT EXISTS reports (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    report_date TEXT NOT NULL,
                    window_label TEXT NOT NULL,
                    total_detections INTEGER NOT NULL,
                    new_panels INTEGER NOT NULL,
                    duplicates_count INTEGER NOT NULL,
                    suspicious_count INTEGER NOT NULL,
                    body_text TEXT NOT NULL,
                    sent_to_telegram INTEGER NOT NULL DEFAULT 0,
                    delivery_error TEXT,
                    created_at TEXT NOT NULL
                );
                """
            )

    def get_setting(self, key: str, default: str = "") -> str:
        with self.connect() as conn:
            row = conn.execute("SELECT value FROM settings WHERE key = ?", (key,)).fetchone()
            return str(row["value"]) if row else default

    def set_setting(self, key: str, value: str) -> None:
        with self.connect() as conn:
            conn.execute(
                """
                INSERT INTO settings (key, value, updated_at)
                VALUES (?, ?, ?)
                ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
                """,
                (key, value, utc_now_iso()),
            )

    def list_sources(self, enabled_only: bool = False) -> list[dict[str, Any]]:
        query = "SELECT * FROM sources"
        if enabled_only:
            query += " WHERE enabled = 1"
        query += " ORDER BY created_at DESC"
        with self.connect() as conn:
            rows = conn.execute(query).fetchall()
            return [dict(r) for r in rows]

    def add_source(self, identifier: str, title: str, source_type: str = "channel") -> int:
        with self.connect() as conn:
            cur = conn.execute(
                """
                INSERT OR IGNORE INTO sources (identifier, title, source_type, enabled, created_at)
                VALUES (?, ?, ?, 1, ?)
                """,
                (identifier.strip(), title.strip() or identifier.strip(), source_type, utc_now_iso()),
            )
            return int(cur.lastrowid or 0)

    def remove_source(self, source_id: int) -> None:
        with self.connect() as conn:
            conn.execute("DELETE FROM sources WHERE id = ?", (source_id,))

    def update_source_cursor(self, source_id: int, last_message_id: int) -> None:
        with self.connect() as conn:
            conn.execute(
                "UPDATE sources SET last_message_id = ?, last_checked_at = ? WHERE id = ?",
                (last_message_id, utc_now_iso(), source_id),
            )

    def find_duplicate_id(self, content_hash: str) -> int | None:
        with self.connect() as conn:
            row = conn.execute(
                "SELECT id FROM detections WHERE content_hash = ? ORDER BY id ASC LIMIT 1",
                (content_hash,),
            ).fetchone()
            return int(row["id"]) if row else None

    def insert_detection(self, record: dict[str, Any]) -> int:
        with self.connect() as conn:
            cur = conn.execute(
                """
                INSERT INTO detections (
                    source_identifier, source_title, message_id, post_link, published_at,
                    panel_name, version, status_claim, evidence_tier, risk_level,
                    risk_reasons_json, links_json, blocked_files_json, content_hash,
                    is_duplicate, duplicate_of_id, raw_excerpt, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    record["source_identifier"],
                    record["source_title"],
                    str(record["message_id"]),
                    record["post_link"],
                    record["published_at"],
                    record["panel_name"],
                    record["version"],
                    record["status_claim"],
                    record["evidence_tier"],
                    record["risk_level"],
                    json.dumps(record["risk_reasons"]),
                    json.dumps(record["links"]),
                    json.dumps(record["blocked_files"]),
                    record["content_hash"],
                    1 if record["is_duplicate"] else 0,
                    record.get("duplicate_of_id"),
                    record["raw_excerpt"][:800],
                    utc_now_iso(),
                ),
            )
            return int(cur.lastrowid or 0)

    def recent_detections(self, since_iso: str | None = None, limit: int = 200) -> list[dict[str, Any]]:
        with self.connect() as conn:
            if since_iso:
                rows = conn.execute(
                    "SELECT * FROM detections WHERE created_at >= ? ORDER BY published_at DESC LIMIT ?",
                    (since_iso, limit),
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT * FROM detections ORDER BY published_at DESC LIMIT ?",
                    (limit,),
                ).fetchall()
            return [self._decode_detection(dict(r)) for r in rows]

    @staticmethod
    def _decode_detection(row: dict[str, Any]) -> dict[str, Any]:
        row["risk_reasons"] = json.loads(row.pop("risk_reasons_json", "[]"))
        row["links"] = json.loads(row.pop("links_json", "[]"))
        row["blocked_files"] = json.loads(row.pop("blocked_files_json", "[]"))
        row["is_duplicate"] = bool(row["is_duplicate"])
        return row

    def save_report(self, report: dict[str, Any]) -> int:
        with self.connect() as conn:
            cur = conn.execute(
                """
                INSERT INTO reports (
                    report_date, window_label, total_detections, new_panels,
                    duplicates_count, suspicious_count, body_text,
                    sent_to_telegram, delivery_error, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    report["report_date"],
                    report["window_label"],
                    report["total_detections"],
                    report["new_panels"],
                    report["duplicates_count"],
                    report["suspicious_count"],
                    report["body_text"],
                    1 if report["sent_to_telegram"] else 0,
                    report.get("delivery_error"),
                    utc_now_iso(),
                ),
            )
            return int(cur.lastrowid or 0)

    def list_reports(self, limit: int = 30) -> list[dict[str, Any]]:
        with self.connect() as conn:
            rows = conn.execute(
                "SELECT * FROM reports ORDER BY created_at DESC LIMIT ?",
                (limit,),
            ).fetchall()
            return [dict(r) for r in rows]

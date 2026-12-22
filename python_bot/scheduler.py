"""APScheduler-based night monitoring schedule and morning report runner."""

from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from apscheduler.schedulers.asyncio import AsyncIOScheduler
from apscheduler.triggers.cron import CronTrigger
from apscheduler.triggers.interval import IntervalTrigger

from config import Settings
from database import Database
from reporter import build_morning_report
from telegram_client import TelegramMonitor

logger = logging.getLogger("panelwatch.scheduler")

DAY_MAP = {"mon": 0, "tue": 1, "wed": 2, "thu": 3, "fri": 4, "sat": 5, "sun": 6}


def _parse_hhmm(value: str, fallback: tuple[int, int]) -> tuple[int, int]:
    try:
        h, m = value.strip().split(":", 1)
        hour, minute = int(h), int(m)
        if 0 <= hour <= 23 and 0 <= minute <= 59:
            return hour, minute
    except Exception:
        pass
    return fallback


class NightScheduler:
    def __init__(self, settings: Settings, db: Database, monitor: TelegramMonitor) -> None:
        self.settings = settings
        self.db = db
        self.monitor = monitor
        self.tz = ZoneInfo(db.get_setting("timezone", settings.timezone))
        self.scheduler = AsyncIOScheduler(timezone=self.tz)

    def _current_schedule(self) -> dict[str, str]:
        return {
            "paused": self.db.get_setting("paused", "0"),
            "start": self.db.get_setting("start_time", self.settings.monitor_start_time),
            "end": self.db.get_setting("end_time", self.settings.monitor_end_time),
            "days": self.db.get_setting("monitor_days", self.settings.monitor_days),
            "report_time": self.db.get_setting("report_time", self.settings.morning_report_time),
            "timezone": self.db.get_setting("timezone", self.settings.timezone),
        }

    def is_within_night_window(self, now: datetime | None = None) -> bool:
        sched = self._current_schedule()
        if sched["paused"] == "1":
            return False

        tz = ZoneInfo(sched["timezone"])
        current = (now or datetime.now(tz)).astimezone(tz)
        allowed_days = {DAY_MAP[d.strip().lower()[:3]] for d in sched["days"].split(",") if d.strip().lower()[:3] in DAY_MAP}
        if not allowed_days:
            return False

        sh, sm = _parse_hhmm(sched["start"], (23, 0))
        eh, em = _parse_hhmm(sched["end"], (6, 0))
        start_min = sh * 60 + sm
        end_min = eh * 60 + em
        cur_min = current.hour * 60 + current.minute

        if start_min <= end_min:
            return current.weekday() in allowed_days and start_min <= cur_min < end_min
        # Overnight window (e.g. 23:00 -> 06:00)
        if cur_min >= start_min:
            return current.weekday() in allowed_days
        prev_day = (current.weekday() - 1) % 7
        return prev_day in allowed_days and cur_min < end_min

    async def poll_job(self) -> None:
        if not self.is_within_night_window():
            return
        try:
            count = await self.monitor.poll_authorized_sources()
            if count:
                logger.info("Saved %d new panel detections during night window", count)
        except Exception as exc:
            logger.exception("Night poll job error: %s", exc)

    async def morning_report_job(self) -> None:
        sched = self._current_schedule()
        if sched["paused"] == "1":
            logger.info("Monitoring is paused; skipping scheduled morning report.")
            return
        since = (datetime.now(timezone.utc) - timedelta(hours=16)).isoformat()
        detections = self.db.recent_detections(since_iso=since, limit=200)
        window_label = f"{sched['start']}–{sched['end']} ({sched['timezone']})"
        report = build_morning_report(detections, window_label=window_label)
        sent, err = await self.monitor.send_report(report["body_text"])
        report["sent_to_telegram"] = sent
        report["delivery_error"] = err
        self.db.save_report(report)
        logger.info("Morning report generated (sent=%s, error=%s)", sent, err)

    def start(self) -> None:
        self.scheduler.add_job(
            self.poll_job,
            trigger=IntervalTrigger(seconds=self.settings.poll_interval_seconds),
            id="night_poll",
            replace_existing=True,
            max_instances=1,
            coalesce=True,
        )
        self.reschedule_report_job()
        self.scheduler.start()
        logger.info("APScheduler started (tz=%s)", self.tz)

    def reschedule_report_job(self) -> None:
        sched = self._current_schedule()
        rh, rm = _parse_hhmm(sched["report_time"], (7, 30))
        tz = ZoneInfo(sched["timezone"])
        self.scheduler.add_job(
            self.morning_report_job,
            trigger=CronTrigger(hour=rh, minute=rm, timezone=tz),
            id="morning_report",
            replace_existing=True,
            max_instances=1,
            coalesce=True,
        )

    def shutdown(self) -> None:
        if self.scheduler.running:
            self.scheduler.shutdown(wait=False)

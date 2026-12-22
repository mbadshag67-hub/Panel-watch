"""24/7 Cloud Worker + Mobile-Friendly FastAPI Dashboard entrypoint."""

from __future__ import annotations

import asyncio
import logging
import os
import secrets
from contextlib import asynccontextmanager
from typing import Any

import uvicorn
from fastapi import Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel

from config import load_settings
from database import Database
from reporter import build_morning_report
from scheduler import NightScheduler
from telegram_client import TelegramMonitor

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("panelwatch.main")

settings = load_settings()
db = Database(settings.db_path)
monitor = TelegramMonitor(settings, db)
scheduler = NightScheduler(settings, db, monitor)


def verify_admin(x_admin_passcode: str = Header(default="")) -> None:
    if not settings.admin_passcode:
        raise HTTPException(status_code=503, detail="PANELWATCH_ADMIN_PASSCODE is not configured.")
    if not secrets.compare_digest(x_admin_passcode, settings.admin_passcode):
        raise HTTPException(status_code=401, detail="Invalid admin passcode.")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    try:
        await monitor.connect()
    except Exception as exc:
        logger.error("Initial Telegram connect failed (will retry in background): %s", exc)
    scheduler.start()
    yield
    scheduler.shutdown()
    await monitor.disconnect()


app = FastAPI(title="PanelWatch Python Worker", lifespan=lifespan)


class SourceIn(BaseModel):
    identifier: str
    title: str = ""
    source_type: str = "channel"


class ScheduleIn(BaseModel):
    start_time: str
    end_time: str
    monitor_days: str
    report_time: str
    timezone: str


@app.get("/health")
async def health() -> dict[str, Any]:
    return {
        "ok": True,
        "within_night_window": scheduler.is_within_night_window(),
        "paused": db.get_setting("paused", "0") == "1",
        "telethon_configured": monitor.user_api_configured,
        "bot_api_configured": monitor.bot_api_configured,
    }


@app.get("/api/sources", dependencies=[Depends(verify_admin)])
async def list_sources() -> list[dict[str, Any]]:
    return db.list_sources()


@app.post("/api/sources", dependencies=[Depends(verify_admin)])
async def add_source(payload: SourceIn) -> dict[str, Any]:
    source_id = db.add_source(payload.identifier, payload.title, payload.source_type)
    return {"id": source_id}


@app.delete("/api/sources/{source_id}", dependencies=[Depends(verify_admin)])
async def delete_source(source_id: int) -> dict[str, bool]:
    db.remove_source(source_id)
    return {"deleted": True}


@app.put("/api/schedule", dependencies=[Depends(verify_admin)])
async def update_schedule(payload: ScheduleIn) -> dict[str, bool]:
    db.set_setting("start_time", payload.start_time)
    db.set_setting("end_time", payload.end_time)
    db.set_setting("monitor_days", payload.monitor_days)
    db.set_setting("report_time", payload.report_time)
    db.set_setting("timezone", payload.timezone)
    scheduler.reschedule_report_job()
    return {"updated": True}


@app.post("/api/monitoring/pause", dependencies=[Depends(verify_admin)])
async def pause_monitoring(paused: bool = True) -> dict[str, bool]:
    db.set_setting("paused", "1" if paused else "0")
    return {"paused": paused}


@app.get("/api/reports", dependencies=[Depends(verify_admin)])
async def get_reports() -> list[dict[str, Any]]:
    return db.list_reports()


@app.post("/api/reports/send-now", dependencies=[Depends(verify_admin)])
async def send_report_now() -> dict[str, Any]:
    detections = db.recent_detections(limit=200)
    report = build_morning_report(detections, window_label="Manual trigger")
    sent, err = await monitor.send_report(report["body_text"])
    report["sent_to_telegram"] = sent
    report["delivery_error"] = err
    report_id = db.save_report(report)
    return {"id": report_id, "sent": sent, "error": err}


if __name__ == "__main__":
    os.environ.setdefault("PYTHONUNBUFFERED", "1")
    try:
        uvicorn.run("main:app", host="0.0.0.0", port=settings.port, reload=False)
    except KeyboardInterrupt:
        asyncio.run(monitor.disconnect())

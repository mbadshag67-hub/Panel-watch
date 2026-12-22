"""Morning report generator and Telegram message chunker."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

MAX_TELEGRAM_LEN = 3900


def build_morning_report(
    detections: list[dict[str, Any]],
    window_label: str,
    report_date: str | None = None,
) -> dict[str, Any]:
    date_label = report_date or datetime.now(timezone.utc).strftime("%Y-%m-%d")
    new_items = [d for d in detections if not d.get("is_duplicate")]
    duplicates = [d for d in detections if d.get("is_duplicate")]
    suspicious = [d for d in detections if d.get("risk_level") in ("suspicious", "scam_warning")]
    patched_or_expired = [d for d in detections if d.get("status_claim") in ("patched", "expired")]

    lines: list[str] = [
        f"PanelWatch Morning Report — {date_label}",
        f"Window: {window_label}",
        "",
        "Summary",
        f"- Total panel posts detected: {len(detections)}",
        f"- New unique panels: {len(new_items)}",
        f"- Duplicate posts skipped/flagged: {len(duplicates)}",
        f"- Patched or expired claims: {len(patched_or_expired)}",
        f"- Suspicious or scam warnings: {len(suspicious)}",
        "",
        "Note: Status labels reflect unverified user-reported claims from monitored posts unless independently verified.",
        "",
    ]

    if not detections:
        lines.append("No Free Fire panel posts were detected during this monitoring window.")
    else:
        for idx, item in enumerate(detections[:40], start=1):
            dup_note = " [DUPLICATE]" if item.get("is_duplicate") else " [NEW]"
            status = str(item.get("status_claim", "unverified")).replace("_", " ").title()
            evidence = str(item.get("evidence_tier", "automated_heuristic")).replace("_", " ")
            lines.append(f"{idx}. {item['panel_name']} ({item['version']}){dup_note}")
            lines.append(f"   Source: {item['source_title']} ({item['source_identifier']})")
            lines.append(f"   Published: {item['published_at']}")
            lines.append(f"   Status: {status} ({evidence})")
            if item.get("post_link"):
                lines.append(f"   Post link: {item['post_link']}")
            if item.get("risk_level") in ("suspicious", "scam_warning"):
                reasons = "; ".join(item.get("risk_reasons") or ["Flagged link or text pattern"])
                lines.append(f"   Warning ({item['risk_level']}): {reasons}")
            if item.get("blocked_files"):
                lines.append(f"   Blocked files (not downloaded): {', '.join(item['blocked_files'])}")
            lines.append("")

    body = "\n".join(lines).strip()
    return {
        "report_date": date_label,
        "window_label": window_label,
        "total_detections": len(detections),
        "new_panels": len(new_items),
        "duplicates_count": len(duplicates),
        "suspicious_count": len(suspicious),
        "body_text": body,
    }


def chunk_message(text: str, limit: int = MAX_TELEGRAM_LEN) -> list[str]:
    if len(text) <= limit:
        return [text]
    chunks: list[str] = []
    remaining = text
    while remaining:
        if len(remaining) <= limit:
            chunks.append(remaining)
            break
        split_at = remaining.rfind("\n", 0, limit)
        if split_at <= 0:
            split_at = limit
        chunks.append(remaining[:split_at].rstrip())
        remaining = remaining[split_at:].lstrip()
    return chunks

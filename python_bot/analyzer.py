"""Free Fire panel post analyzer with strict evidence separation and safety guardrails.

Never downloads or executes external APKs, archives, or binaries.
Never marks a panel as verified working based solely on post claims.
"""

from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass, field
from typing import Iterable

PANEL_KEYWORDS = re.compile(
    r"\b(free\s*fire|ff\s*(?:max|panel|injector|mod|regedit|headshot)|"
    r"panel|ob\s*\d{2}|injector|aimbot|regedit|sensitivity\s*panel|"
    r"anti[- ]?ban|drip\s*client|macro\s*panel|headshot\s*panel|ffh4x)\b",
    re.IGNORECASE,
)

VERSION_RE = re.compile(
    r"\b(?:v(?:er(?:sion)?)?[\s.:_-]*(\d+(?:\.\d+){0,3}[a-z]?)|ob\s*(\d{2,3}))\b",
    re.IGNORECASE,
)

URL_RE = re.compile(r"https?://[^\s<>\"')\]]+", re.IGNORECASE)

DANGEROUS_EXT_RE = re.compile(
    r"\.(apk|xapk|apks|obb|zip|rar|7z|exe|bat|cmd|sh|lua|dll|msi|scr)(?:\?|#|$|\b)",
    re.IGNORECASE,
)

SHORTENER_DOMAINS = (
    "bit.ly",
    "tinyurl.com",
    "t.ly",
    "cutt.ly",
    "shorturl.at",
    "rebrand.ly",
    "is.gd",
    "rb.gy",
    "linkvertise.com",
    "ouo.io",
    "shrinkme.io",
    "adf.ly",
    "exe.io",
    "gplinks.co",
    "droplink.co",
    "mdiskshortner.link",
)

SCAM_PATTERNS = [
    (re.compile(r"100%\s*(?:safe|anti[- ]?ban|undetected|no\s*ban)", re.I), "Exaggerated 100% safe / anti-ban claim"),
    (re.compile(r"(?:free\s*diamonds?|unlimited\s*diamonds?|diamond\s*generator)", re.I), "Free/unlimited diamonds lure"),
    (re.compile(r"(?:send\s*(?:otp|password|login)|account\s*credentials|id\s*and\s*password)", re.I), "Requests account credentials or OTP"),
    (re.compile(r"(?:pay\s*first|dm\s*for\s*key|upi|crypto\s*only|gift\s*card|guaranteed\s*no\s*ban)", re.I), "Upfront payment or private-key solicitation"),
    (re.compile(r"(?:disable\s*play\s*protect|turn\s*off\s*antivirus|allow\s*unknown\s*sources)", re.I), "Instructs disabling device security"),
]

WORKING_CLAIM_RE = re.compile(r"\b(working|updated|live|active|fixed|new\s*update|tested\s*ok|no\s*crash)\b", re.I)
PATCHED_RE = re.compile(r"\b(patched|detected|ban\s*wave|bann?ing|fixed\s*by\s*garena|not\s*working|maintenance)\b", re.I)
EXPIRED_RE = re.compile(r"\b(expired|outdated|old\s*version|key\s*expired|dead\s*link|discontinued|closed)\b", re.I)


@dataclass
class AnalysisResult:
    is_relevant: bool
    panel_name: str = "Unidentified Panel"
    version: str = "Unknown"
    status_claim: str = "unverified"
    evidence_tier: str = "automated_heuristic"
    risk_level: str = "clean"
    risk_reasons: list[str] = field(default_factory=list)
    links: list[str] = field(default_factory=list)
    blocked_files: list[str] = field(default_factory=list)
    content_hash: str = ""


def _normalize_for_hash(text: str) -> str:
    cleaned = URL_RE.sub("", text.lower())
    cleaned = re.sub(r"[^a-z0-9]+", " ", cleaned).strip()
    return cleaned


def _extract_panel_name(text: str) -> str:
    first_lines = [line.strip() for line in text.splitlines() if line.strip()][:4]
    for line in first_lines:
        clean = re.sub(r"[🔥⚡✅❌⚠️🚨📢💎🎮👑]+", "", line).strip(" -:|#*[]()")
        if 3 <= len(clean) <= 64 and PANEL_KEYWORDS.search(clean):
            return clean
    match = re.search(r"([A-Za-z0-9][A-Za-z0-9 _-]{2,36}(?:panel|injector|regedit|mod|client))", text, re.I)
    if match:
        return match.group(1).strip()
    return "Unidentified Free Fire Panel"


def _extract_version(text: str) -> str:
    found: list[str] = []
    for m in VERSION_RE.finditer(text):
        if m.group(1):
            found.append(f"v{m.group(1)}")
        elif m.group(2):
            found.append(f"OB{m.group(2)}")
    unique = list(dict.fromkeys(found))
    return " / ".join(unique[:2]) if unique else "Unknown"


def analyze_message(text: str, attachment_names: Iterable[str] = ()) -> AnalysisResult:
    text = (text or "").strip()
    attachments = [a.strip() for a in attachment_names if a and a.strip()]
    if not text and not attachments:
        return AnalysisResult(is_relevant=False)

    combined = f"{text}\n{' '.join(attachments)}"
    if not PANEL_KEYWORDS.search(combined):
        return AnalysisResult(is_relevant=False)

    links = list(dict.fromkeys(URL_RE.findall(text)))[:15]
    risk_reasons: list[str] = []
    blocked_files: list[str] = []

    # Check attachments strictly by filename metadata — never download them.
    for filename in attachments:
        if DANGEROUS_EXT_RE.search(filename):
            blocked_files.append(f"{filename} (blocked — not downloaded)")

    for url in links:
        lower_url = url.lower()
        if any(domain in lower_url for domain in SHORTENER_DOMAINS):
            risk_reasons.append(f"URL shortener/monetized redirect detected: {url[:60]}")
        if DANGEROUS_EXT_RE.search(lower_url):
            blocked_files.append(f"Linked binary/archive ignored: {url[:60]}")
        if lower_url.startswith("http://"):
            risk_reasons.append(f"Unencrypted HTTP link: {url[:60]}")

    for pattern, reason in SCAM_PATTERNS:
        if pattern.search(text):
            risk_reasons.append(reason)

    # Honest status classification: NEVER upgrade post claims to "verified working".
    if PATCHED_RE.search(text):
        status_claim = "patched"
        evidence_tier = "user_reported_claim"
    elif EXPIRED_RE.search(text):
        status_claim = "expired"
        evidence_tier = "user_reported_claim"
    elif WORKING_CLAIM_RE.search(text):
        status_claim = "reported_working"
        evidence_tier = "user_reported_claim"
    else:
        status_claim = "unverified"
        evidence_tier = "automated_heuristic"

    if blocked_files or any("credentials" in r.lower() or "diamonds" in r.lower() or "disabling" in r.lower() for r in risk_reasons):
        risk_level = "scam_warning"
    elif risk_reasons:
        risk_level = "suspicious"
    else:
        risk_level = "clean"

    norm = _normalize_for_hash(text)
    content_hash = hashlib.sha256((norm or combined.lower()).encode("utf-8")).hexdigest()[:24]

    return AnalysisResult(
        is_relevant=True,
        panel_name=_extract_panel_name(text),
        version=_extract_version(combined),
        status_claim=status_claim,
        evidence_tier=evidence_tier,
        risk_level=risk_level,
        risk_reasons=list(dict.fromkeys(risk_reasons)),
        links=links,
        blocked_files=list(dict.fromkeys(blocked_files)),
        content_hash=content_hash,
    )

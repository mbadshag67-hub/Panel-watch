import crypto from 'node:crypto';
import type {AnalysisOutput, EvidenceTier, RiskLevel, StatusClaim} from './types.js';
import {sanitizeExternalUrl} from './security.js';

const PANEL_KEYWORDS =
  /\b(free\s*fire|ff\s*(?:max|panel|injector|mod|regedit|headshot)|panel|ob\s*\d{2}|injector|aimbot|regedit|sensitivity\s*panel|anti[- ]?ban|drip\s*client|macro\s*panel|headshot\s*panel|ffh4x)\b/i;

const VERSION_RE = /\b(?:v(?:er(?:sion)?)?[\s.:_-]*(\d+(?:\.\d+){0,3}[a-z]?)|ob\s*(\d{2,3}))\b/gi;
const URL_RE = /https?:\/\/[^\s<>"')\]]+/gi;
const DANGEROUS_EXT_RE = /\.(apk|xapk|apks|obb|zip|rar|7z|exe|bat|cmd|sh|lua|dll|msi|scr)(?:\?|#|$|\b)/i;

const SHORTENER_DOMAINS = [
  'bit.ly',
  'tinyurl.com',
  't.ly',
  'cutt.ly',
  'shorturl.at',
  'rebrand.ly',
  'is.gd',
  'rb.gy',
  'linkvertise.com',
  'ouo.io',
  'shrinkme.io',
  'adf.ly',
  'exe.io',
  'gplinks.co',
  'droplink.co',
  'mdiskshortner.link',
];

const SCAM_PATTERNS: Array<{re: RegExp; reason: string; highRisk: boolean}> = [
  {
    re: /100%\s*(?:safe|anti[- ]?ban|undetected|no\s*ban)/i,
    reason: 'Exaggerated 100% safe / anti-ban claim',
    highRisk: false,
  },
  {
    re: /(?:free\s*diamonds?|unlimited\s*diamonds?|diamond\s*generator)/i,
    reason: 'Free/unlimited diamonds lure',
    highRisk: true,
  },
  {
    re: /(?:send\s*(?:otp|password|login)|account\s*credentials|id\s*and\s*password)/i,
    reason: 'Requests account credentials or OTP',
    highRisk: true,
  },
  {
    re: /(?:pay\s*first|dm\s*for\s*key|upi|crypto\s*only|gift\s*card|guaranteed\s*no\s*ban)/i,
    reason: 'Upfront payment or private-key solicitation',
    highRisk: false,
  },
  {
    re: /(?:disable\s*play\s*protect|turn\s*off\s*antivirus|allow\s*unknown\s*sources)/i,
    reason: 'Instructs disabling device security',
    highRisk: true,
  },
];

const WORKING_CLAIM_RE = /\b(working|updated|live|active|fixed|new\s*update|tested\s*ok|no\s*crash)\b/i;
const PATCHED_RE = /\b(patched|detected|ban\s*wave|bann?ing|fixed\s*by\s*garena|not\s*working|maintenance)\b/i;
const EXPIRED_RE = /\b(expired|outdated|old\s*version|key\s*expired|dead\s*link|discontinued|closed)\b/i;

function normalizeForHash(text: string): string {
  return text
    .replace(URL_RE, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function extractPanelName(text: string): string {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 4);

  for (const line of lines) {
    const cleaned = line
      .replace(/[^\p{L}\p{N}\s._:+()-]/gu, '')
      .replace(/^[\s\-:|#*[\]()]+|[\s\-:|#*[\]()]+$/g, '')
      .trim();
    if (cleaned.length >= 3 && cleaned.length <= 64 && PANEL_KEYWORDS.test(cleaned)) {
      return cleaned;
    }
  }

  const match = /([A-Za-z0-9][A-Za-z0-9 _-]{2,36}(?:panel|injector|regedit|mod|client))/i.exec(text);
  if (match && match[1]) {
    return match[1].trim();
  }
  return 'Unidentified Free Fire Panel';
}

function extractVersion(text: string): string {
  const found: string[] = [];
  for (const match of text.matchAll(VERSION_RE)) {
    if (match[1]) found.push(`v${match[1]}`);
    else if (match[2]) found.push(`OB${match[2]}`);
  }
  const unique = Array.from(new Set(found));
  return unique.length > 0 ? unique.slice(0, 2).join(' / ') : 'Unknown';
}

export function analyzePost(rawText: string, attachmentNames: string[] = []): AnalysisOutput {
  const text = (rawText || '').trim();
  const attachments = attachmentNames.map((n) => n.trim()).filter(Boolean);
  if (!text && attachments.length === 0) {
    return {
      isRelevant: false,
      panelName: '',
      version: 'Unknown',
      statusClaim: 'unverified',
      evidenceTier: 'automated_heuristic',
      riskLevel: 'clean',
      riskReasons: [],
      links: [],
      blockedFiles: [],
      contentHash: '',
    };
  }

  const combined = `${text}\n${attachments.join(' ')}`;
  if (!PANEL_KEYWORDS.test(combined)) {
    return {
      isRelevant: false,
      panelName: '',
      version: 'Unknown',
      statusClaim: 'unverified',
      evidenceTier: 'automated_heuristic',
      riskLevel: 'clean',
      riskReasons: [],
      links: [],
      blockedFiles: [],
      contentHash: '',
    };
  }

  const rawLinks = Array.from(new Set(text.match(URL_RE) ?? [])).slice(0, 15);
  const links = rawLinks.map(sanitizeExternalUrl).filter(Boolean);
  const riskReasons: string[] = [];
  const blockedFiles: string[] = [];
  let hasHighRisk = false;

  // Safety rule: record attachment names only; never download or fetch external files.
  for (const fileName of attachments) {
    if (DANGEROUS_EXT_RE.test(fileName)) {
      blockedFiles.push(`${fileName} (blocked — not downloaded)`);
      hasHighRisk = true;
    }
  }

  for (const link of links) {
    const lower = link.toLowerCase();
    if (SHORTENER_DOMAINS.some((domain) => lower.includes(domain))) {
      riskReasons.push(`URL shortener/monetized redirect detected: ${link.slice(0, 60)}`);
    }
    if (DANGEROUS_EXT_RE.test(lower)) {
      blockedFiles.push(`Linked binary/archive blocked: ${link.slice(0, 60)}`);
      hasHighRisk = true;
    }
    if (lower.startsWith('http://')) {
      riskReasons.push(`Unencrypted HTTP link: ${link.slice(0, 60)}`);
    }
  }

  for (const rule of SCAM_PATTERNS) {
    if (rule.re.test(text)) {
      riskReasons.push(rule.reason);
      if (rule.highRisk) hasHighRisk = true;
    }
  }

  // Never falsely mark a panel as verified working from post claims.
  let statusClaim: StatusClaim = 'unverified';
  let evidenceTier: EvidenceTier = 'automated_heuristic';

  if (PATCHED_RE.test(text)) {
    statusClaim = 'patched';
    evidenceTier = 'user_reported_claim';
  } else if (EXPIRED_RE.test(text)) {
    statusClaim = 'expired';
    evidenceTier = 'user_reported_claim';
  } else if (WORKING_CLAIM_RE.test(text)) {
    statusClaim = 'reported_working';
    evidenceTier = 'user_reported_claim';
  }

  let riskLevel: RiskLevel = 'clean';
  if (hasHighRisk) riskLevel = 'scam_warning';
  else if (riskReasons.length > 0) riskLevel = 'suspicious';

  const normalized = normalizeForHash(text);
  const contentHash = crypto
    .createHash('sha256')
    .update(normalized || combined.toLowerCase())
    .digest('hex')
    .slice(0, 24);

  return {
    isRelevant: true,
    panelName: extractPanelName(text),
    version: extractVersion(combined),
    statusClaim,
    evidenceTier,
    riskLevel,
    riskReasons: Array.from(new Set(riskReasons)),
    links,
    blockedFiles: Array.from(new Set(blockedFiles)),
    contentHash,
  };
}

import type {PanelDetection} from './types.js';

const MAX_TELEGRAM_LEN = 3900;

export interface BuiltReport {
  reportDate: string;
  windowLabel: string;
  totalDetections: number;
  newPanels: number;
  duplicatesCount: number;
  suspiciousCount: number;
  patchedOrExpiredCount: number;
  bodyText: string;
}

export function buildMorningReport(
  detections: PanelDetection[],
  windowLabel: string,
  reportDate?: string
): BuiltReport {
  const dateLabel = reportDate || new Date().toISOString().slice(0, 10);
  const newItems = detections.filter((d) => !d.isDuplicate);
  const duplicates = detections.filter((d) => d.isDuplicate);
  const suspicious = detections.filter(
    (d) => d.riskLevel === 'suspicious' || d.riskLevel === 'scam_warning'
  );
  const patchedOrExpired = detections.filter(
    (d) => d.statusClaim === 'patched' || d.statusClaim === 'expired'
  );

  const lines: string[] = [
    `PanelWatch Morning Report — ${dateLabel}`,
    `Window: ${windowLabel}`,
    '',
    'Summary',
    `- Total panel posts detected: ${detections.length}`,
    `- New unique panels: ${newItems.length}`,
    `- Duplicate posts detected: ${duplicates.length}`,
    `- Patched or expired claims: ${patchedOrExpired.length}`,
    `- Suspicious or scam warnings: ${suspicious.length}`,
    '',
    'Evidence notice: Status labels distinguish user-reported claims from manually verified checks.',
    '',
  ];

  if (detections.length === 0) {
    lines.push('No Free Fire panel posts were detected during this monitoring window.');
  } else {
    detections.slice(0, 40).forEach((item, idx) => {
      const tag = item.isDuplicate ? '[DUPLICATE]' : '[NEW]';
      const status = item.statusClaim.replace(/_/g, ' ');
      const evidence = item.evidenceTier.replace(/_/g, ' ');
      lines.push(`${idx + 1}. ${item.panelName} (${item.version}) ${tag}`);
      lines.push(`   Source: ${item.sourceTitle} (${item.sourceIdentifier})`);
      lines.push(`   Published: ${item.publishedAt}`);
      lines.push(`   Status: ${status} (${evidence})`);
      if (item.verificationNote) {
        lines.push(`   Verification note: ${item.verificationNote}`);
      }
      if (item.postLink) {
        lines.push(`   Post link: ${item.postLink}`);
      }
      if (item.riskLevel !== 'clean') {
        const reasons =
          item.riskReasons.length > 0
            ? item.riskReasons.join('; ')
            : 'Flagged link or post pattern';
        lines.push(`   Warning (${item.riskLevel.replace(/_/g, ' ')}): ${reasons}`);
      }
      if (item.blockedFiles.length > 0) {
        lines.push(`   Blocked files (not downloaded): ${item.blockedFiles.join(', ')}`);
      }
      lines.push('');
    });
  }

  return {
    reportDate: dateLabel,
    windowLabel,
    totalDetections: detections.length,
    newPanels: newItems.length,
    duplicatesCount: duplicates.length,
    suspiciousCount: suspicious.length,
    patchedOrExpiredCount: patchedOrExpired.length,
    bodyText: lines.join('\n').trim(),
  };
}

export function chunkTelegramMessage(text: string, limit = MAX_TELEGRAM_LEN): string[] {
  if (text.length <= limit) return [text];
  const chunks: string[] = [];
  let remaining = text;
  while (remaining.length > 0) {
    if (remaining.length <= limit) {
      chunks.push(remaining);
      break;
    }
    let splitAt = remaining.lastIndexOf('\n', limit);
    if (splitAt <= 0) splitAt = limit;
    chunks.push(remaining.slice(0, splitAt).trimEnd());
    remaining = remaining.slice(splitAt).trimStart();
  }
  return chunks;
}

/**
 * Busyness levels and "how busy is it right now" summaries, mirroring
 * spots.BusynessReport in docs/database.md (level is empty, some_seats, or
 * packed). The server decides which reports are current (they expire after
 * one hour) and sends a summary; these helpers shape it for the screen.
 */

/** @typedef {'empty' | 'some_seats' | 'packed'} BusynessLevel */
/**
 * @typedef {{
 *   id: number,
 *   spot: number,
 *   level: BusynessLevel,
 *   reported_at: string,
 *   expires_at: string,
 * }} BusynessReport
 */
/**
 * GET spots/<id>/busyness/ response; level null means Unknown.
 * @typedef {{
 *   spot: number,
 *   level: BusynessLevel | null,
 *   reported_at: string | null,
 *   expires_at: string | null,
 *   report_count: number,
 *   counts: Record<BusynessLevel, number>,
 * }} ServerBusynessSummary
 */
/**
 * What the busyness card shows; null when there are no current reports.
 * @typedef {null | {
 *   level: BusynessLevel,
 *   label: string,
 *   reportedAt: Date,
 *   recentCount: number,
 *   counts: Record<BusynessLevel, number>,
 * }} BusynessSummary
 */

/** @type {{ value: BusynessLevel, label: string }[]} */
export const BUSYNESS_LEVELS = [
  { value: 'empty', label: 'Empty' },
  { value: 'some_seats', label: 'Some seats' },
  { value: 'packed', label: 'Packed' },
];

/** Colors for each level, shared by the busyness card and the map pins. */
export const BUSYNESS_COLORS = { empty: '#1e7d4f', some_seats: '#b7791f', packed: '#c0392b' };
/** Pins and badges for spots with no current report. */
export const UNKNOWN_BUSYNESS_COLOR = '#8a96a3';

/** @param {BusynessLevel} level */
export function busynessLabel(level) {
  return BUSYNESS_LEVELS.find((item) => item.value === level)?.label ?? 'Unknown';
}

/**
 * The card summary for a server summary.
 * @param {ServerBusynessSummary} server
 * @returns {BusynessSummary}
 */
export function toBusynessSummary(server) {
  if (!server.level) return null;
  return {
    level: server.level,
    label: busynessLabel(server.level),
    reportedAt: new Date(server.reported_at),
    recentCount: server.report_count,
    counts: { ...server.counts },
  };
}

/**
 * The summary after the user's own check-in, so the card updates without
 * reloading: the new report is the latest, so it sets the level.
 * @param {BusynessSummary} summary
 * @param {BusynessReport} report
 * @returns {BusynessSummary}
 */
export function addReportToSummary(summary, report) {
  const counts = summary ? { ...summary.counts } : { empty: 0, some_seats: 0, packed: 0 };
  counts[report.level] += 1;
  return {
    level: report.level,
    label: busynessLabel(report.level),
    reportedAt: new Date(report.reported_at),
    recentCount: (summary?.recentCount ?? 0) + 1,
    counts,
  };
}

/** "just now", "1 min ago", "25 min ago", "1 hr ago". @param {Date} then @param {Date} [now] */
export function formatTimeAgo(then, now = new Date()) {
  const minutes = Math.floor((now.getTime() - then.getTime()) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  return `${Math.floor(minutes / 60)} hr ago`;
}

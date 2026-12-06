import {
  addReportToSummary,
  busynessLabel,
  formatTimeAgo,
  toBusynessSummary,
} from '../busyness';

const NOW = new Date(2026, 10, 16, 15, 0);
const minutesBefore = (minutes) => new Date(NOW.getTime() - minutes * 60 * 1000);

const SERVER = {
  spot: 1,
  level: 'some_seats',
  reported_at: minutesBefore(5).toISOString(),
  expires_at: minutesBefore(-55).toISOString(),
  report_count: 3,
  counts: { empty: 0, some_seats: 1, packed: 2 },
};

describe('busynessLabel', () => {
  it('labels each database level', () => {
    expect(busynessLabel('empty')).toBe('Empty');
    expect(busynessLabel('some_seats')).toBe('Some seats');
    expect(busynessLabel('packed')).toBe('Packed');
  });
});

describe('toBusynessSummary', () => {
  it("uses the server's latest level and counts", () => {
    expect(toBusynessSummary(SERVER)).toEqual({
      level: 'some_seats',
      label: 'Some seats',
      reportedAt: minutesBefore(5),
      recentCount: 3,
      counts: { empty: 0, some_seats: 1, packed: 2 },
    });
  });

  it('returns null when the server says Unknown', () => {
    const unknown = { ...SERVER, level: null, reported_at: null, expires_at: null, report_count: 0, counts: { empty: 0, some_seats: 0, packed: 0 } };
    expect(toBusynessSummary(unknown)).toBeNull();
  });
});

describe('addReportToSummary', () => {
  const report = { id: 9, spot: 1, level: 'empty', reported_at: NOW.toISOString(), expires_at: minutesBefore(-60).toISOString() };

  it('makes the new report the latest and counts it', () => {
    expect(addReportToSummary(toBusynessSummary(SERVER), report)).toEqual({
      level: 'empty',
      label: 'Empty',
      reportedAt: NOW,
      recentCount: 4,
      counts: { empty: 1, some_seats: 1, packed: 2 },
    });
  });

  it('starts a summary when busyness was Unknown', () => {
    expect(addReportToSummary(null, report)).toEqual({
      level: 'empty',
      label: 'Empty',
      reportedAt: NOW,
      recentCount: 1,
      counts: { empty: 1, some_seats: 0, packed: 0 },
    });
  });
});

describe('formatTimeAgo', () => {
  it('formats recent times in minutes and older ones in hours', () => {
    expect(formatTimeAgo(minutesBefore(0), NOW)).toBe('just now');
    expect(formatTimeAgo(minutesBefore(1), NOW)).toBe('1 min ago');
    expect(formatTimeAgo(minutesBefore(45), NOW)).toBe('45 min ago');
    expect(formatTimeAgo(minutesBefore(130), NOW)).toBe('2 hr ago');
  });
});

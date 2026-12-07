import {
  formatAttendance,
  formatSessionTime,
  isSessionActive,
  isSessionFull,
  sessionStatusLabel,
  sessionTimes,
} from '../sessions';

const NOW = new Date(2026, 11, 6, 14, 37, 45);
const at = (dayOffset, hour, minute = 0) => new Date(2026, 11, 6 + dayOffset, hour, minute).toISOString();

describe('sessionTimes', () => {
  it('starts now, rounded down to the minute', () => {
    const { starts_at, ends_at } = sessionTimes(0, 60, NOW);
    expect(new Date(starts_at)).toEqual(new Date(2026, 11, 6, 14, 37));
    expect(new Date(ends_at)).toEqual(new Date(2026, 11, 6, 15, 37));
  });

  it('starts later and lasts the chosen length', () => {
    const { starts_at, ends_at } = sessionTimes(30, 120, NOW);
    expect(new Date(starts_at)).toEqual(new Date(2026, 11, 6, 15, 7));
    expect(new Date(ends_at).getTime() - new Date(starts_at).getTime()).toBe(120 * 60000);
  });
});

describe('formatSessionTime', () => {
  it('says Today or Tomorrow for nearby days', () => {
    expect(formatSessionTime(at(0, 15), at(0, 16), NOW)).toMatch(/^Today, /);
    expect(formatSessionTime(at(1, 9), at(1, 10), NOW)).toMatch(/^Tomorrow, /);
  });

  it('uses the date for later days', () => {
    expect(formatSessionTime(at(3, 9), at(3, 10), NOW)).not.toMatch(/^(Today|Tomorrow)/);
  });
});

describe('labels', () => {
  it('names each status', () => {
    expect(sessionStatusLabel('in_progress')).toBe('Happening now');
    expect(sessionStatusLabel('upcoming')).toBe('Upcoming');
    expect(sessionStatusLabel('completed')).toBe('Ended');
    expect(sessionStatusLabel('cancelled')).toBe('Cancelled');
  });

  it('knows which sessions can still change', () => {
    expect(isSessionActive('upcoming')).toBe(true);
    expect(isSessionActive('in_progress')).toBe(true);
    expect(isSessionActive('completed')).toBe(false);
    expect(isSessionActive('cancelled')).toBe(false);
  });

  it('counts attendance including the host', () => {
    expect(formatAttendance({ going_count: 3, capacity: 4 })).toBe('3 of 4 going');
    expect(isSessionFull({ going_count: 3, capacity: 4 })).toBe(false);
    expect(isSessionFull({ going_count: 4, capacity: 4 })).toBe(true);
  });
});

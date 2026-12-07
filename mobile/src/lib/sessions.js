/**
 * Study Circles helpers: labels, times, and the host form's choices. Limits
 * mirror backend/study_sessions/serializers.py.
 */

/** @typedef {'upcoming' | 'in_progress' | 'completed' | 'cancelled' | 'no_show'} SessionStatus */

export const MIN_CAPACITY = 2; // The host takes one slot.
export const MAX_CAPACITY = 20;
export const DEFAULT_CAPACITY = 4;

/** Start choices, in minutes from now. */
export const START_OPTIONS = [
  { minutes: 0, label: 'Now' },
  { minutes: 15, label: 'In 15 min' },
  { minutes: 30, label: 'In 30 min' },
  { minutes: 60, label: 'In 1 hr' },
  { minutes: 120, label: 'In 2 hr' },
];

/** Length choices, in minutes (sessions last 15 minutes to 2 hours). */
export const LENGTH_OPTIONS = [
  { minutes: 30, label: '30 min' },
  { minutes: 60, label: '1 hr' },
  { minutes: 90, label: '1.5 hr' },
  { minutes: 120, label: '2 hr' },
];

const STATUS_LABELS = {
  in_progress: 'Happening now',
  upcoming: 'Upcoming',
  completed: 'Ended',
  no_show: 'Ended',
  cancelled: 'Cancelled',
};

/** @param {SessionStatus} status */
export function sessionStatusLabel(status) {
  return STATUS_LABELS[status] ?? status;
}

/** @param {SessionStatus} status */
export function isSessionActive(status) {
  return status === 'upcoming' || status === 'in_progress';
}

/**
 * Start and end times for the host form, rounded down to the minute.
 * @param {number} startInMinutes @param {number} lengthMinutes @param {Date} [now]
 */
export function sessionTimes(startInMinutes, lengthMinutes, now = new Date()) {
  const start = new Date(now.getTime() + startInMinutes * 60000);
  start.setSeconds(0, 0);
  const end = new Date(start.getTime() + lengthMinutes * 60000);
  return { starts_at: start.toISOString(), ends_at: end.toISOString() };
}

/** @param {Date} a @param {Date} b */
const sameDay = (a, b) => a.toDateString() === b.toDateString();

/** @param {Date} date */
const timeOfDay = (date) => date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

/**
 * "Today, 3:00 PM – 4:00 PM", "Tomorrow, …", or "Mon, Dec 8, …".
 * @param {string} startsAt @param {string} endsAt @param {Date} [now]
 */
export function formatSessionTime(startsAt, endsAt, now = new Date()) {
  const start = new Date(startsAt);
  const end = new Date(endsAt);
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  const day = sameDay(start, now)
    ? 'Today'
    : sameDay(start, tomorrow)
      ? 'Tomorrow'
      : start.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  return `${day}, ${timeOfDay(start)} – ${timeOfDay(end)}`;
}

/** "3 of 4 going". @param {{ going_count: number, capacity: number }} session */
export function formatAttendance(session) {
  return `${session.going_count} of ${session.capacity} going`;
}

/** @param {{ going_count: number, capacity: number }} session */
export function isSessionFull(session) {
  return session.going_count >= session.capacity;
}

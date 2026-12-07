/**
 * Study Circles (study session) data access.
 *
 * Uses the authenticated /study-sessions/ routes in docs/api-contract.md.
 * The host, RSVP owner, and status come from the server, never the app.
 */

import { apiGet, apiPost } from './client';

/**
 * @typedef {import('../lib/sessions').SessionStatus} SessionStatus
 * @typedef {{
 *   id: number,
 *   title: string,
 *   course: { code: string },
 *   spot: { id: number, name: string },
 *   host: { username: string },
 *   starts_at: string,
 *   ends_at: string,
 *   capacity: number,
 *   going_count: number,
 *   status: SessionStatus,
 *   cancellation_reason: string,
 *   is_host: boolean,
 *   my_rsvp: 'going' | 'cancelled' | null,
 * }} StudySession
 * @typedef {StudySession & { attendees: { username: string }[] }} StudySessionDetail
 * @typedef {{
 *   spot: number,
 *   course_code: string,
 *   starts_at: string,
 *   ends_at: string,
 *   capacity: number,
 * }} NewSession
 */

/**
 * Path for in-progress and upcoming sessions, soonest first (in-progress
 * sessions come first because they started earlier).
 * @param {{ mine?: boolean, spotId?: number, status?: 'in_progress' | 'upcoming' }} [filters]
 */
export function sessionListPath({ mine, spotId, status } = {}) {
  const query = [
    mine ? 'mine=true' : null,
    spotId != null ? `spot=${spotId}` : null,
    status ? `status=${status}` : null,
  ].filter(Boolean).join('&');
  return `study-sessions/${query ? `?${query}` : ''}`;
}

/** First page of sessions. @param {Parameters<typeof sessionListPath>[0]} [filters] @returns {Promise<StudySession[]>} */
export async function listSessions(filters) {
  return (await apiGet(sessionListPath(filters))).results;
}

/** @param {number} id @returns {Promise<StudySessionDetail>} */
export async function getSession(id) {
  return apiGet(`study-sessions/${id}/`);
}

/** Host a session; the host is automatically going. @param {NewSession} input @returns {Promise<StudySessionDetail>} */
export async function createSession(input) {
  const courseCode = input.course_code.trim();
  if (!courseCode) throw new Error('Enter a course code, like CS 180.');
  return apiPost('study-sessions/', { ...input, course_code: courseCode });
}

/** @param {number} id @returns {Promise<StudySessionDetail>} */
export async function joinSession(id) {
  return apiPost(`study-sessions/${id}/join/`, {});
}

/** @param {number} id @returns {Promise<StudySessionDetail>} */
export async function leaveSession(id) {
  return apiPost(`study-sessions/${id}/leave/`, {});
}

/** Host only. @param {number} id @returns {Promise<StudySessionDetail>} */
export async function cancelSession(id) {
  return apiPost(`study-sessions/${id}/cancel/`, {});
}

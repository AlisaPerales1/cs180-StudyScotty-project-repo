import { apiGet, apiPost } from './client';

export const REPORT_STATUSES = ['pending', 'reviewed', 'dismissed'];
/** @typedef {{ id: number, username: string }} ReportUser */
/** @typedef {{ id: number, title: string, host_username: string, status: string, starts_at: string, ends_at: string, cancellation_reason: string }} ReportSession */
/** @typedef {{ id: number, reporter_id: number, reporter_username: string, target_id: number, target_type: 'user' | 'session', target_name: string, session_status: string | null, reason: string, details: string, status: string, created_at: string, reviewed_at: string | null, reviewed_by: string | null, review_action: string, review_note: string, account_action_id: number | null }} Report */
/** @typedef {'dismiss' | 'resolve' | 'suspend' | 'ban' | 'cancel_session'} ReviewAction */

/** @param {{ target_id: number, target_type: 'user' | 'session', reason: string, details: string }} input */
export function submitReport(input) {
  return apiPost('moderation/reports/', input);
}

/** @param {number} id @returns {Promise<ReportSession>} */
export function getReportSession(id) {
  return apiGet(`moderation/report-targets/sessions/${id}/`);
}

/** @param {number} id @param {ReviewAction} action @param {string} note @param {string} [ends_at] @returns {Promise<Report>} */
export function reviewReport(id, action, note, ends_at) {
  return apiPost(`moderation/reports/${id}/review/`, {
    action, note, ...(ends_at ? { ends_at } : {}),
  });
}

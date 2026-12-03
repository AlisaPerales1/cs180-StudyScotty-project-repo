import { apiGet, apiPost } from './client';

/** @typedef {'active' | 'suspended' | 'banned'} AccountState */
/** @typedef {'suspend' | 'ban' | 'restore'} AccountAction */
/** @typedef {{ user_id: number, username: string, email: string, state: AccountState, ends_at: string | null, is_staff: boolean, is_active: boolean, submitted_count: number, received_count: number }} ModerationAccount */
/** @typedef {{ user_id: number, username: string, is_staff: boolean }} AccountAccess */

/** @returns {Promise<AccountAccess>} */
export function getModerationAccess() {
  return apiGet('moderation/access/');
}

/** @param {number} userId @param {AccountAction} action @param {{ reason?: string, ends_at?: string }} body */
export function moderateAccount(userId, action, body) {
  return apiPost(`moderation/users/${userId}/${action}/`, body);
}

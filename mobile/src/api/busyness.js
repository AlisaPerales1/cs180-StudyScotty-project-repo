/**
 * Busyness report (spot check-in) data access.
 *
 * Uses the authenticated GET/POST spots/<id>/busyness/ routes in
 * docs/api-contract.md. The server re-checks proximity with
 * backend/common/proximity.py and sets reported_at/expires_at itself; the app
 * sends only the level and the user's position, which is not stored.
 */

import { toBusynessSummary } from '../lib/busyness';
import { apiGet, apiPost } from './client';

/** @typedef {import('../lib/busyness').BusynessReport} BusynessReport */
/** @typedef {import('../lib/busyness').BusynessLevel} BusynessLevel */
/** @typedef {import('../lib/busyness').BusynessSummary} BusynessSummary */

/** Thrown when the server rejects a check-in; `message` is the server's text. */
export class CheckInRejectedError extends Error {
  /** @param {'too_far' | 'spot_not_found' | 'invalid_level'} code @param {string} [message] */
  constructor(code, message = code) {
    super(message);
    this.code = code;
  }
}

/** Current busyness for a spot, or null when Unknown. @param {number} spotId @returns {Promise<BusynessSummary>} */
export async function getBusynessSummary(spotId) {
  return toBusynessSummary(await apiGet(`spots/${spotId}/busyness/`));
}

/**
 * Create a busyness report from a check-in.
 * @param {number} spotId
 * @param {{ level: BusynessLevel, latitude: number, longitude: number, accuracy?: number | null }} input
 * @returns {Promise<BusynessReport>}
 */
export async function createBusynessReport(spotId, { level, latitude, longitude, accuracy }) {
  try {
    return await apiPost(`spots/${spotId}/busyness/`, { level, latitude, longitude, accuracy: accuracy ?? null });
  } catch (error) {
    if (error.status === 404) throw new CheckInRejectedError('spot_not_found', error.message);
    if (error.status === 400 && error.data?.location) {
      throw new CheckInRejectedError('too_far', [].concat(error.data.location).join(' '));
    }
    if (error.status === 400 && error.data?.level) {
      throw new CheckInRejectedError('invalid_level', [].concat(error.data.level).join(' '));
    }
    throw error;
  }
}

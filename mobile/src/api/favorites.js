/**
 * Favorite spots data access.
 *
 * Uses the authenticated spots favorites routes in docs/api-contract.md:
 * GET favorites/, and GET/PUT/DELETE spots/<id>/favorite/. The current user is
 * implied by the access token. There is at most one favorite per user and
 * spot, so adding twice is a no-op, and removing a non-favorite is harmless.
 */

import { apiDelete, apiGet, apiPut } from './client';

/**
 * @typedef {{
 *   spot: { id: number, name: string },
 *   opening_reminder_enabled: boolean,
 *   created_at: string,
 * }} Favorite
 */

/** The 404 detail the backend uses for "spot exists but is not a favorite". */
const NOT_A_FAVORITE = 'This spot is not in your favorites.';

/** All of the user's favorites, newest first (follows every page). @returns {Promise<Favorite[]>} */
export async function listFavorites() {
  /** @type {Favorite[]} */
  const favorites = [];
  for (let page = 1; ; page += 1) {
    const data = await apiGet(`spots/favorites/${page > 1 ? `?page=${page}` : ''}`);
    favorites.push(...data.results);
    if (!data.next) return favorites;
  }
}

/**
 * The favorite for one spot, or null if the spot is not a favorite. An
 * unknown spot still throws.
 * @param {number} spotId @returns {Promise<Favorite | null>}
 */
export async function getFavorite(spotId) {
  try {
    return await apiGet(`spots/${spotId}/favorite/`);
  } catch (error) {
    if (error.status === 404 && error.data?.detail === NOT_A_FAVORITE) return null;
    throw error;
  }
}

/** Idempotent: keeps an existing favorite and its reminder setting. @param {number} spotId @returns {Promise<Favorite>} */
export async function addFavorite(spotId) {
  return apiPut(`spots/${spotId}/favorite/`, {});
}

/** No-op if the spot is not a favorite. @param {number} spotId @returns {Promise<void>} */
export async function removeFavorite(spotId) {
  await apiDelete(`spots/${spotId}/favorite/`);
}

/**
 * Turn the opening reminder flag on or off. Turning it on favorites the spot
 * if needed, because the flag lives on the favorite. Turning it off never
 * creates a favorite.
 * @param {number} spotId @param {boolean} enabled
 * @returns {Promise<Favorite | null>}
 */
export async function setOpeningReminderEnabled(spotId, enabled) {
  if (!enabled && !(await getFavorite(spotId))) return null;
  return apiPut(`spots/${spotId}/favorite/`, { opening_reminder_enabled: enabled });
}

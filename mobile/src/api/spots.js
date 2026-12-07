/**
 * Spot data access, using GET spots/ and GET spots/<id>/ in
 * docs/api-contract.md.
 *
 * Coordinates are strings because Django REST Framework serializes
 * DecimalField values as strings. Feature fields are null when unknown, and
 * list rows carry the latest current busyness report (null when none).
 */

import { apiGet } from './client';

/**
 * @typedef {{
 *   id: number,
 *   name: string,
 *   description: string,
 *   busyness_level?: import('../lib/busyness').BusynessLevel | null,
 *   busyness_reported_at?: string | null,
 *   latitude: string,
 *   longitude: string,
 *   noise_level: 'quiet' | 'moderate' | 'loud' | null,
 *   has_outlets: boolean | null,
 *   has_wifi: boolean | null,
 *   is_indoor: boolean | null,
 *   is_group_friendly: boolean | null,
 *   hours_status: import('../lib/hours').HoursStatus,
 * }} SpotPin
 * @typedef {SpotPin & {
 *   location_details: string,
 *   timezone: string,
 *   opening_hours: import('../lib/hours').OpeningInterval[],
 * }} Spot
 * @typedef {{
 *   noise_level?: 'quiet' | 'moderate' | 'loud',
 *   has_outlets?: boolean,
 *   has_wifi?: boolean,
 *   is_indoor?: boolean,
 *   is_group_friendly?: boolean,
 * }} SpotFilters
 */

/** Stops a runaway loop if the server keeps returning `next`. */
const MAX_PAGES = 20;

/** @param {SpotFilters} filters @param {number} page */
export function spotListPath(filters = {}, page = 1) {
  const params = Object.entries(filters)
    .filter(([, value]) => value !== undefined && value !== null)
    .map(([key, value]) => `${key}=${encodeURIComponent(String(value))}`);
  if (page > 1) params.push(`page=${page}`);
  return `spots/${params.length ? `?${params.join('&')}` : ''}`;
}

/**
 * Every spot matching the filters (all pages), sorted by name.
 * @param {SpotFilters} [filters]
 * @returns {Promise<SpotPin[]>}
 */
export async function listSpots(filters = {}) {
  /** @type {SpotPin[]} */
  const spots = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const data = await apiGet(spotListPath(filters, page));
    spots.push(...data.results);
    if (!data.next) break;
  }
  return spots;
}

/** @param {number} spotId @returns {Promise<Spot>} */
export function getSpot(spotId) {
  return apiGet(`spots/${spotId}/`);
}

/**
 * Spot features for the discovery map and list: the filter chips and the
 * short feature line shown under a spot's name.
 */

import { BUSYNESS_COLORS, UNKNOWN_BUSYNESS_COLOR, busynessLabel, formatTimeAgo } from './busyness';

/** @typedef {import('../api/spots').SpotPin} SpotPin */
/** @typedef {import('../api/spots').SpotFilters} SpotFilters */

/** @type {{ key: string, label: string, filter: SpotFilters }[]} */
export const SPOT_FILTERS = [
  { key: 'quiet', label: 'Quiet', filter: { noise_level: 'quiet' } },
  { key: 'outlets', label: 'Outlets', filter: { has_outlets: true } },
  { key: 'wifi', label: 'Wi-Fi', filter: { has_wifi: true } },
  { key: 'indoor', label: 'Indoor', filter: { is_indoor: true } },
  { key: 'group', label: 'Group-friendly', filter: { is_group_friendly: true } },
];

const NOISE_LABELS = { quiet: 'Quiet', moderate: 'Some noise', loud: 'Lively' };

/**
 * The API filters for the selected chip keys.
 * @param {string[]} keys
 * @returns {SpotFilters}
 */
export function filtersFor(keys) {
  return SPOT_FILTERS
    .filter((option) => keys.includes(option.key))
    .reduce((filters, option) => ({ ...filters, ...option.filter }), {});
}

/**
 * A short line of what a spot is known to have, e.g. "Quiet · Outlets · Wi-Fi · Indoor".
 * Unknown features are left out rather than shown as missing.
 * @param {SpotPin} spot
 */
export function spotFeatureSummary(spot) {
  return [
    spot.noise_level ? NOISE_LABELS[spot.noise_level] : null,
    spot.has_outlets ? 'Outlets' : null,
    spot.has_wifi ? 'Wi-Fi' : null,
    spot.is_indoor === true ? 'Indoor' : spot.is_indoor === false ? 'Outdoor' : null,
    spot.is_group_friendly ? 'Group-friendly' : null,
  ].filter(Boolean).join(' · ');
}

/** Map legend, in pin-color order. */
export const BUSYNESS_LEGEND = [
  { label: 'Empty', color: BUSYNESS_COLORS.empty },
  { label: 'Some seats', color: BUSYNESS_COLORS.some_seats },
  { label: 'Packed', color: BUSYNESS_COLORS.packed },
  { label: 'Unknown', color: UNKNOWN_BUSYNESS_COLOR },
];

/**
 * Pin color and label for how busy a spot is right now, e.g. "Packed · 5 min ago".
 * The server only sends unexpired reports, so no level means Unknown.
 * @param {SpotPin} spot
 * @param {Date} [now]
 * @returns {{ color: string, label: string }}
 */
export function spotBusyness(spot, now = new Date()) {
  if (!spot.busyness_level) return { color: UNKNOWN_BUSYNESS_COLOR, label: 'Busyness unknown' };
  const label = busynessLabel(spot.busyness_level);
  const age = spot.busyness_reported_at ? ` · ${formatTimeAgo(new Date(spot.busyness_reported_at), now)}` : '';
  return { color: BUSYNESS_COLORS[spot.busyness_level] ?? UNKNOWN_BUSYNESS_COLOR, label: `${label}${age}` };
}

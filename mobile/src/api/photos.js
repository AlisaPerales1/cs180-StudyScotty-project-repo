/**
 * Geotagged spot photos, using GET/POST spots/<id>/photos/ and
 * DELETE spots/<id>/photos/<photo_id>/ in docs/api-contract.md.
 *
 * A photo is uploaded with where the phone was when it was taken; the server
 * rejects photos taken more than about 100 m from the spot.
 */

import { apiDelete, apiGet, apiPostForm } from './client';

/**
 * @typedef {{
 *   id: number,
 *   spot: number,
 *   url: string,
 *   caption: string,
 *   latitude: string | null,
 *   longitude: string | null,
 *   distance_meters: number | null,
 *   uploader: { username: string },
 *   is_mine: boolean,
 *   created_at: string,
 * }} SpotPhoto
 */

/** Matches the caption limit on spots.SpotPhoto. */
export const CAPTION_MAX_LENGTH = 250;

/**
 * The newest photos of a spot (first page).
 * @param {number} spotId
 * @returns {Promise<{ photos: SpotPhoto[], total: number }>}
 */
export async function listPhotos(spotId) {
  const data = await apiGet(`spots/${spotId}/photos/`);
  return { photos: data.results, total: data.count };
}

/**
 * @param {number} spotId
 * @param {{
 *   uri: string,
 *   caption?: string,
 *   position: import('../lib/proximity').Position,
 * }} photo uri is the camera's file (or data: URL on web)
 * @returns {Promise<SpotPhoto>}
 */
export async function uploadPhoto(spotId, { uri, caption = '', position }) {
  const form = new FormData();
  if (uri.startsWith('data:') || uri.startsWith('blob:')) {
    // Web: the browser needs a real Blob.
    form.append('photo', await (await fetch(uri)).blob(), 'photo.jpg');
  } else {
    // React Native's FormData reads the file from its URI.
    form.append('photo', /** @type {any} */ ({ uri, name: 'photo.jpg', type: 'image/jpeg' }));
  }
  form.append('caption', caption.trim());
  form.append('latitude', String(position.latitude));
  form.append('longitude', String(position.longitude));
  if (position.accuracy != null) form.append('accuracy', String(position.accuracy));
  return apiPostForm(`spots/${spotId}/photos/`, form);
}

/** @param {number} spotId @param {number} photoId */
export function deletePhoto(spotId, photoId) {
  return apiDelete(`spots/${spotId}/photos/${photoId}/`);
}

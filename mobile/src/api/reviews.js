/**
 * Spot review data access.
 *
 * Uses the authenticated GET/POST spots/<id>/reviews/ contract in
 * docs/api-contract.md. Review fields mirror spots.Review in docs/database.md:
 * rating is a whole number 1–5 and required, comment is optional text.
 * Each user has at most one review per spot; saving again replaces it.
 */

import { apiGet, apiPost } from './client';
import { MOCK_SPOTS } from './spots';

/**
 * @typedef {{ username: string, first_name: string, last_name: string }} ReviewAuthor
 * @typedef {{
 *   id: number,
 *   spot: number,
 *   author: ReviewAuthor,
 *   rating: number,
 *   comment: string,
 *   created_at: string,
 *   updated_at: string,
 * }} Review
 * @typedef {{
 *   review_count: number,
 *   average_rating: number | null,
 *   rating_counts: Record<'1' | '2' | '3' | '4' | '5', number>,
 * }} RatingSummary
 * @typedef {{
 *   reviews: Review[],
 *   summary: RatingSummary,
 *   myReview: Review | null,
 *   hasMore: boolean,
 * }} ReviewPage
 * @typedef {{ id: number, name: string }} SpotSummary
 */

export const RATING_MIN = 1;
export const RATING_MAX = 5;
/** Matches REVIEW_COMMENT_MAX_LENGTH in backend/spots/serializers.py. */
export const COMMENT_MAX_LENGTH = 1000;

/**
 * Spot name for the screen title. The spots endpoints are not implemented yet,
 * so this still reads the mock spot list in ./spots.
 * @param {number} spotId
 * @returns {Promise<SpotSummary>}
 */
export async function getSpotSummary(spotId) {
  const spot = MOCK_SPOTS.find((item) => item.id === spotId);
  if (!spot) throw new Error('Spot not found');
  return { id: spot.id, name: spot.name };
}

/**
 * One page of reviews, newest first, plus a summary of every review and the
 * signed-in user's own review (wherever it is in the list).
 * @param {number} spotId
 * @param {number} [page]
 * @returns {Promise<ReviewPage>}
 */
export async function listReviews(spotId, page = 1) {
  const query = page > 1 ? `?page=${page}` : '';
  const data = await apiGet(`spots/${spotId}/reviews/${query}`);
  return {
    reviews: data.results,
    summary: data.summary,
    myReview: data.my_review ?? null,
    hasMore: Boolean(data.next),
  };
}

/**
 * Create the signed-in user's review, or replace it if they already have one.
 * @param {number} spotId
 * @param {{ rating: number, comment: string }} input
 * @returns {Promise<Review>}
 */
export async function saveReview(spotId, { rating, comment }) {
  if (!Number.isInteger(rating) || rating < RATING_MIN || rating > RATING_MAX) {
    throw new Error(`Rating must be between ${RATING_MIN} and ${RATING_MAX}.`);
  }
  return apiPost(`spots/${spotId}/reviews/`, { rating, comment: comment.trim() });
}

/**
 * Summary after saving one rating, so the screen can update without reloading.
 * Pass previousRating when an existing review was replaced.
 * @param {RatingSummary} summary
 * @param {number} rating
 * @param {number | null} [previousRating]
 * @returns {RatingSummary}
 */
export function applyRatingToSummary(summary, rating, previousRating = null) {
  /** @type {Record<string, number>} */
  const rating_counts = { ...summary.rating_counts };
  let review_count = summary.review_count;
  if (previousRating != null) {
    rating_counts[String(previousRating)] -= 1;
  } else {
    review_count += 1;
  }
  rating_counts[String(rating)] += 1;
  const total = Object.entries(rating_counts)
    .reduce((sum, [star, count]) => sum + Number(star) * count, 0);
  return {
    review_count,
    average_rating: review_count ? total / review_count : null,
    rating_counts: /** @type {RatingSummary['rating_counts']} */ (rating_counts),
  };
}

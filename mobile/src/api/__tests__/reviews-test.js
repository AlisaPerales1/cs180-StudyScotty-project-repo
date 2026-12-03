import { applyRatingToSummary, listReviews, saveReview } from '../reviews';
import { getAccessToken } from '../tokenStorage';

jest.mock('expo-router', () => ({ router: { replace: jest.fn() } }));
jest.mock('../tokenStorage', () => ({
  clearTokens: jest.fn(),
  getAccessToken: jest.fn(),
}));

const reply = (status, data) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: () => 'application/json' },
  json: async () => data,
});

const SUMMARY = {
  review_count: 2,
  average_rating: 4,
  rating_counts: { 1: 0, 2: 0, 3: 1, 4: 0, 5: 1 },
};

beforeEach(() => {
  jest.clearAllMocks();
  global.fetch = jest.fn();
  getAccessToken.mockResolvedValue('stored-access');
});

afterEach(() => jest.restoreAllMocks());

describe('listReviews', () => {
  it('loads the first page with a bearer token', async () => {
    const review = { id: 7, spot: 3, rating: 5 };
    fetch.mockResolvedValue(reply(200, {
      count: 21, next: 'http://host/api/v1/spots/3/reviews/?page=2', previous: null,
      results: [review], summary: SUMMARY,
    }));

    const page = await listReviews(3);

    expect(fetch.mock.calls[0][0]).toMatch(/\/spots\/3\/reviews\/$/);
    expect(fetch.mock.calls[0][1].method).toBe('GET');
    expect(fetch.mock.calls[0][1].headers.Authorization).toBe('Bearer stored-access');
    expect(page).toEqual({ reviews: [review], summary: SUMMARY, myReview: null, hasMore: true });
  });

  it("returns the signed-in user's own review", async () => {
    const mine = { id: 4, spot: 3, rating: 2 };
    fetch.mockResolvedValue(reply(200, {
      count: 1, next: null, previous: null, results: [], summary: SUMMARY, my_review: mine,
    }));

    expect((await listReviews(3)).myReview).toEqual(mine);
  });

  it('requests later pages and reports when there are no more', async () => {
    fetch.mockResolvedValue(reply(200, {
      count: 21, next: null, previous: 'x', results: [], summary: SUMMARY,
    }));

    const page = await listReviews(3, 2);

    expect(fetch.mock.calls[0][0]).toMatch(/\/spots\/3\/reviews\/\?page=2$/);
    expect(page.hasMore).toBe(false);
  });
});

describe('saveReview', () => {
  it('posts the rating and trimmed comment', async () => {
    const saved = { id: 8, spot: 3, rating: 4, comment: 'Quiet.' };
    fetch.mockResolvedValue(reply(201, saved));

    await expect(saveReview(3, { rating: 4, comment: '  Quiet.  ' })).resolves.toEqual(saved);

    const [url, options] = fetch.mock.calls[0];
    expect(url).toMatch(/\/spots\/3\/reviews\/$/);
    expect(options.method).toBe('POST');
    expect(JSON.parse(options.body)).toEqual({ rating: 4, comment: 'Quiet.' });
  });

  it('rejects an invalid rating without calling the server', async () => {
    for (const rating of [0, 6, 4.5]) {
      await expect(saveReview(3, { rating, comment: '' })).rejects.toThrow('between 1 and 5');
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it('surfaces server validation errors', async () => {
    fetch.mockResolvedValue(reply(400, { rating: ['Ensure this value is less than or equal to 5.'] }));

    await expect(saveReview(3, { rating: 5, comment: '' }))
      .rejects.toThrow('rating: Ensure this value is less than or equal to 5.');
  });
});

describe('applyRatingToSummary', () => {
  it('updates the count, star bucket, and average', () => {
    expect(applyRatingToSummary(SUMMARY, 1)).toEqual({
      review_count: 3,
      average_rating: 3,
      rating_counts: { 1: 1, 2: 0, 3: 1, 4: 0, 5: 1 },
    });
  });

  it('starts from an empty summary', () => {
    const empty = { review_count: 0, average_rating: null, rating_counts: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } };
    expect(applyRatingToSummary(empty, 4)).toMatchObject({ review_count: 1, average_rating: 4 });
  });

  it('moves an updated rating between buckets without changing the count', () => {
    expect(applyRatingToSummary(SUMMARY, 1, 5)).toEqual({
      review_count: 2,
      average_rating: 2,
      rating_counts: { 1: 1, 2: 0, 3: 1, 4: 0, 5: 0 },
    });
  });
});

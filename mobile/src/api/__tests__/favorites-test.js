import { addFavorite, getFavorite, listFavorites, removeFavorite, setOpeningReminderEnabled } from '../favorites';
import { getAccessToken } from '../tokenStorage';

jest.mock('expo-router', () => ({ router: { replace: jest.fn() } }));
jest.mock('../tokenStorage', () => ({
  clearTokens: jest.fn(),
  getAccessToken: jest.fn(),
}));

const reply = (status, data) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: () => (data === undefined ? '' : 'application/json') },
  json: async () => data,
  text: async () => '',
});

const FAVORITE = { spot: { id: 1, name: 'Rivera Library' }, opening_reminder_enabled: false, created_at: '2026-11-13T21:05:00Z' };
const NOT_A_FAVORITE = { detail: 'This spot is not in your favorites.' };

const call = (index) => {
  const [url, options] = fetch.mock.calls[index];
  return { url, method: options.method, body: options.body && JSON.parse(options.body), headers: options.headers };
};

beforeEach(() => {
  jest.clearAllMocks();
  global.fetch = jest.fn();
  getAccessToken.mockResolvedValue('stored-access');
});

describe('listFavorites', () => {
  it('loads the favorites with a bearer token', async () => {
    fetch.mockResolvedValue(reply(200, { count: 1, next: null, previous: null, results: [FAVORITE] }));

    await expect(listFavorites()).resolves.toEqual([FAVORITE]);
    expect(call(0)).toMatchObject({ method: 'GET', headers: { Authorization: 'Bearer stored-access' } });
    expect(call(0).url).toMatch(/\/spots\/favorites\/$/);
  });

  it('follows every page', async () => {
    const second = { ...FAVORITE, spot: { id: 2, name: 'Orbach Science Library' } };
    fetch
      .mockResolvedValueOnce(reply(200, { count: 21, next: 'http://host/api/v1/spots/favorites/?page=2', previous: null, results: [FAVORITE] }))
      .mockResolvedValueOnce(reply(200, { count: 21, next: null, previous: 'x', results: [second] }));

    await expect(listFavorites()).resolves.toEqual([FAVORITE, second]);
    expect(call(1).url).toMatch(/\/spots\/favorites\/\?page=2$/);
  });
});

describe('getFavorite', () => {
  it('returns the favorite', async () => {
    fetch.mockResolvedValue(reply(200, FAVORITE));

    await expect(getFavorite(1)).resolves.toEqual(FAVORITE);
    expect(call(0).url).toMatch(/\/spots\/1\/favorite\/$/);
  });

  it('returns null when the spot is not a favorite', async () => {
    fetch.mockResolvedValue(reply(404, NOT_A_FAVORITE));

    await expect(getFavorite(1)).resolves.toBeNull();
  });

  it('still fails for a spot that does not exist', async () => {
    fetch.mockResolvedValue(reply(404, { detail: 'Not found.' }));

    await expect(getFavorite(999)).rejects.toThrow('Not found.');
  });
});

describe('addFavorite', () => {
  it('PUTs an empty body so an existing reminder setting is kept', async () => {
    fetch.mockResolvedValue(reply(201, FAVORITE));

    await expect(addFavorite(1)).resolves.toEqual(FAVORITE);
    expect(call(0)).toMatchObject({ method: 'PUT', body: {} });
    expect(call(0).url).toMatch(/\/spots\/1\/favorite\/$/);
  });
});

describe('removeFavorite', () => {
  it('sends DELETE and accepts the empty 204 reply', async () => {
    fetch.mockResolvedValue(reply(204));

    await expect(removeFavorite(1)).resolves.toBeUndefined();
    expect(call(0)).toMatchObject({ method: 'DELETE' });
    expect(call(0).url).toMatch(/\/spots\/1\/favorite\/$/);
  });
});

describe('setOpeningReminderEnabled', () => {
  it('turning it on PUTs the flag, which favorites the spot if needed', async () => {
    const saved = { ...FAVORITE, opening_reminder_enabled: true };
    fetch.mockResolvedValue(reply(201, saved));

    await expect(setOpeningReminderEnabled(1, true)).resolves.toEqual(saved);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(call(0)).toMatchObject({ method: 'PUT', body: { opening_reminder_enabled: true } });
  });

  it('turning it off updates an existing favorite', async () => {
    fetch
      .mockResolvedValueOnce(reply(200, { ...FAVORITE, opening_reminder_enabled: true }))
      .mockResolvedValueOnce(reply(200, FAVORITE));

    await expect(setOpeningReminderEnabled(1, false)).resolves.toEqual(FAVORITE);
    expect(call(1)).toMatchObject({ method: 'PUT', body: { opening_reminder_enabled: false } });
  });

  it('turning it off for a non-favorite does not create one', async () => {
    fetch.mockResolvedValue(reply(404, NOT_A_FAVORITE));

    await expect(setOpeningReminderEnabled(1, false)).resolves.toBeNull();
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

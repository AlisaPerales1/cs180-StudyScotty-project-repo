import { CheckInRejectedError, createBusynessReport, getBusynessSummary } from '../busyness';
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

const AT_RIVERA = { latitude: 33.9741, longitude: -117.3282, accuracy: 10 };
const REPORT = { id: 31, spot: 1, level: 'packed', reported_at: '2026-11-13T21:05:00Z', expires_at: '2026-11-13T22:05:00Z' };

beforeEach(() => {
  jest.clearAllMocks();
  global.fetch = jest.fn();
  getAccessToken.mockResolvedValue('stored-access');
});

describe('getBusynessSummary', () => {
  it("turns the server's summary into the card summary", async () => {
    fetch.mockResolvedValue(reply(200, {
      spot: 1, level: 'some_seats', reported_at: '2026-11-13T21:05:00Z', expires_at: '2026-11-13T22:05:00Z',
      report_count: 3, counts: { empty: 0, some_seats: 1, packed: 2 },
    }));

    await expect(getBusynessSummary(1)).resolves.toEqual({
      level: 'some_seats',
      label: 'Some seats',
      reportedAt: new Date('2026-11-13T21:05:00Z'),
      recentCount: 3,
      counts: { empty: 0, some_seats: 1, packed: 2 },
    });
    const [url, options] = fetch.mock.calls[0];
    expect(url).toMatch(/\/spots\/1\/busyness\/$/);
    expect(options.headers.Authorization).toBe('Bearer stored-access');
  });

  it('returns null when busyness is Unknown', async () => {
    fetch.mockResolvedValue(reply(200, {
      spot: 1, level: null, reported_at: null, expires_at: null,
      report_count: 0, counts: { empty: 0, some_seats: 0, packed: 0 },
    }));

    await expect(getBusynessSummary(1)).resolves.toBeNull();
  });
});

describe('createBusynessReport', () => {
  it('posts the level and position, and returns the server report', async () => {
    fetch.mockResolvedValue(reply(201, REPORT));

    await expect(createBusynessReport(1, { level: 'packed', ...AT_RIVERA })).resolves.toEqual(REPORT);
    const [url, options] = fetch.mock.calls[0];
    expect(url).toMatch(/\/spots\/1\/busyness\/$/);
    expect(options.method).toBe('POST');
    expect(JSON.parse(options.body)).toEqual({ level: 'packed', ...AT_RIVERA });
  });

  it('sends a missing accuracy as null', async () => {
    fetch.mockResolvedValue(reply(201, REPORT));

    await createBusynessReport(1, { level: 'packed', latitude: 33.9741, longitude: -117.3282 });
    expect(JSON.parse(fetch.mock.calls[0][1].body).accuracy).toBeNull();
  });

  it("maps the server's proximity rejection to too_far", async () => {
    const message = 'You are about 656 m from this spot. Move within 100 m to report how busy it is.';
    fetch.mockResolvedValue(reply(400, { location: [message] }));

    const request = createBusynessReport(1, { level: 'empty', ...AT_RIVERA });
    await expect(request).rejects.toBeInstanceOf(CheckInRejectedError);
    await expect(request).rejects.toMatchObject({ code: 'too_far', message });
  });

  it('maps unknown levels and spots', async () => {
    fetch.mockResolvedValueOnce(reply(400, { level: ['"full" is not a valid choice.'] }));
    await expect(createBusynessReport(1, { level: 'full', ...AT_RIVERA })).rejects.toMatchObject({ code: 'invalid_level' });

    fetch.mockResolvedValueOnce(reply(404, { detail: 'Not found.' }));
    await expect(createBusynessReport(999, { level: 'empty', ...AT_RIVERA })).rejects.toMatchObject({ code: 'spot_not_found' });
  });

  it('passes other errors through', async () => {
    fetch.mockResolvedValue(reply(500, { detail: 'Server error' }));

    const request = createBusynessReport(1, { level: 'empty', ...AT_RIVERA });
    await expect(request).rejects.not.toBeInstanceOf(CheckInRejectedError);
    await expect(request).rejects.toThrow('Server error');
  });
});

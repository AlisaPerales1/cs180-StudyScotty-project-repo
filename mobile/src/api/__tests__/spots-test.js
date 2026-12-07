import { apiGet } from '../client';
import { getSpot, listSpots, spotListPath } from '../spots';

jest.mock('../client', () => ({ apiGet: jest.fn() }));

const pin = (id) => ({ id, name: `Spot ${id}`, latitude: '33.974100', longitude: '-117.328200' });

beforeEach(() => jest.clearAllMocks());

describe('spotListPath', () => {
  it('builds the filter query', () => {
    expect(spotListPath()).toBe('spots/');
    expect(spotListPath({ noise_level: 'quiet', has_outlets: true, has_wifi: undefined }))
      .toBe('spots/?noise_level=quiet&has_outlets=true');
    expect(spotListPath({ is_indoor: false }, 2)).toBe('spots/?is_indoor=false&page=2');
  });
});

describe('listSpots', () => {
  it('collects every page for the map', async () => {
    apiGet
      .mockResolvedValueOnce({ count: 3, next: 'http://x/api/v1/spots/?page=2', results: [pin(1), pin(2)] })
      .mockResolvedValueOnce({ count: 3, next: null, results: [pin(3)] });

    const spots = await listSpots({ has_wifi: true });

    expect(spots.map((spot) => spot.id)).toEqual([1, 2, 3]);
    expect(apiGet.mock.calls).toEqual([['spots/?has_wifi=true'], ['spots/?has_wifi=true&page=2']]);
  });

  it('passes server errors through', async () => {
    apiGet.mockRejectedValue(new Error('has_wifi: Use true or false.'));
    await expect(listSpots()).rejects.toThrow('has_wifi: Use true or false.');
  });
});

it('getSpot reads the spot detail', async () => {
  apiGet.mockResolvedValue(pin(4));
  await expect(getSpot(4)).resolves.toEqual(pin(4));
  expect(apiGet).toHaveBeenCalledWith('spots/4/');
});

import { filtersFor, spotBusyness, spotFeatureSummary } from '../spots';

describe('filtersFor', () => {
  it('combines the selected chips into API filters', () => {
    expect(filtersFor([])).toEqual({});
    expect(filtersFor(['quiet', 'wifi', 'group'])).toEqual({ noise_level: 'quiet', has_wifi: true, is_group_friendly: true });
  });
});

describe('spotFeatureSummary', () => {
  it('lists what a spot is known to have', () => {
    expect(spotFeatureSummary({
      noise_level: 'quiet', has_outlets: true, has_wifi: true, is_indoor: true, is_group_friendly: false,
    })).toBe('Quiet · Outlets · Wi-Fi · Indoor');
    expect(spotFeatureSummary({
      noise_level: 'loud', has_outlets: false, has_wifi: null, is_indoor: false, is_group_friendly: true,
    })).toBe('Lively · Outdoor · Group-friendly');
  });

  it('is empty when nothing is known', () => {
    expect(spotFeatureSummary({
      noise_level: null, has_outlets: null, has_wifi: null, is_indoor: null, is_group_friendly: null,
    })).toBe('');
  });
});

describe('spotBusyness', () => {
  const now = new Date('2026-12-06T18:00:00Z');

  it('colors a pin by its latest report', () => {
    expect(spotBusyness({ busyness_level: 'empty', busyness_reported_at: '2026-12-06T17:45:00Z' }, now))
      .toEqual({ color: '#1e7d4f', label: 'Empty · 15 min ago' });
    expect(spotBusyness({ busyness_level: 'some_seats', busyness_reported_at: '2026-12-06T17:59:30Z' }, now))
      .toEqual({ color: '#b7791f', label: 'Some seats · just now' });
  });

  it('is gray and unknown without a current report', () => {
    expect(spotBusyness({ busyness_level: null, busyness_reported_at: null }, now))
      .toEqual({ color: '#8a96a3', label: 'Busyness unknown' });
  });
});

import { fireEvent, render, screen } from '@testing-library/react-native';
import DiscoverScreen from '../app/discovery';
import CampusMap from '../components/CampusMap';
import { apiGet } from '../api/client';

const mockRouter = { push: jest.fn() };
const mockMarkers = [];

jest.mock('../api/client', () => ({ apiGet: jest.fn() }));
jest.mock('expo-router', () => ({
  Link: ({ children }) => { const { Text } = require('react-native'); return <Text>{children}</Text>; },
  useRouter: () => mockRouter,
  useFocusEffect: (callback) => require('react').useEffect(callback, [callback]),
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }) => { const { View } = require('react-native'); return <View>{children}</View>; },
}));
jest.mock('react-native-maps', () => {
  const { View } = require('react-native');
  return {
    __esModule: true,
    default: ({ children }) => <View>{children}</View>,
    Marker: (props) => { mockMarkers.push(props); return null; },
  };
});

const page = (results) => ({ count: results.length, next: null, previous: null, results });
const RIVERA = {
  id: 1, name: 'Rivera Library', description: '', latitude: '33.974100', longitude: '-117.328200',
  noise_level: 'quiet', has_outlets: true, has_wifi: true, is_indoor: true, is_group_friendly: true, hours_status: 'unknown',
};
const LAWN = {
  ...RIVERA, id: 4, name: 'Bell Tower Lawn', latitude: '33.973800', longitude: '-117.328100',
  noise_level: 'moderate', has_outlets: false, is_indoor: false,
  busyness_level: 'packed', busyness_reported_at: new Date(Date.now() - 5 * 60000).toISOString(),
};

beforeEach(() => {
  jest.clearAllMocks();
  mockMarkers.length = 0;
});

describe('campus map', () => {
  it('puts a pin at each spot, colored by busyness, that opens the spot', async () => {
    const onSelectSpot = jest.fn();
    await render(<CampusMap spots={[RIVERA, LAWN]} onSelectSpot={onSelectSpot} />);

    expect(mockMarkers.map((marker) => marker.coordinate)).toEqual([
      { latitude: 33.9741, longitude: -117.3282 },
      { latitude: 33.9738, longitude: -117.3281 },
    ]);
    expect(mockMarkers[0].title).toBe('Rivera Library');
    expect(mockMarkers[0].description).toBe('Busyness unknown · Tap for details');
    expect(mockMarkers[0].pinColor).toBe('#8a96a3');
    expect(mockMarkers[1].description).toBe('Packed · 5 min ago · Tap for details');
    expect(mockMarkers[1].pinColor).toBe('#c0392b');

    mockMarkers[1].onCalloutPress();
    expect(onSelectSpot).toHaveBeenCalledWith(LAWN);
  });
});

describe('discovery screen', () => {
  it('shows spots from the server on the map and in the list', async () => {
    apiGet.mockResolvedValue(page([LAWN, RIVERA]));

    await render(<DiscoverScreen />);

    expect(await screen.findByText('Rivera Library ›')).toBeOnTheScreen();
    expect(screen.getByText('Some noise · Wi-Fi · Outdoor · Group-friendly')).toBeOnTheScreen();
    expect(screen.getByText('Packed · 5 min ago')).toBeOnTheScreen();
    expect(screen.getByText('Busyness unknown')).toBeOnTheScreen();
    expect(apiGet).toHaveBeenCalledWith('spots/');
    expect(mockMarkers.map((marker) => marker.title)).toContain('Bell Tower Lawn');

    mockMarkers.find((marker) => marker.title === 'Rivera Library').onCalloutPress();
    expect(mockRouter.push).toHaveBeenCalledWith('/spots/1');
  });

  it('filters by feature', async () => {
    apiGet.mockResolvedValue(page([])).mockResolvedValueOnce(page([LAWN, RIVERA]));
    await render(<DiscoverScreen />);
    await screen.findByText('Rivera Library ›');

    await fireEvent.press(screen.getByText('Quiet'));
    await fireEvent.press(screen.getByText('Outlets'));

    expect(apiGet).toHaveBeenLastCalledWith('spots/?noise_level=quiet&has_outlets=true');
    expect(await screen.findByText('No spots match these filters.')).toBeOnTheScreen();
  });

  it('offers a retry when spots fail to load', async () => {
    apiGet.mockRejectedValueOnce(new Error('Network request failed')).mockResolvedValueOnce(page([RIVERA]));
    await render(<DiscoverScreen />);

    expect(await screen.findByText('Could not load study spots. Network request failed')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Try again'));

    expect(await screen.findByText('Rivera Library ›')).toBeOnTheScreen();
  });
});

import { fireEvent, render, screen } from '@testing-library/react-native';
import SpotDetailScreen from '../app/spots/[id]/index';
import { getBusynessSummary } from '../api/busyness';
import { getFavorite, setOpeningReminderEnabled } from '../api/favorites';
import { getSpot } from '../api/spots';
import { disableOpeningReminder, enableOpeningReminder, syncOpeningReminder } from '../lib/reminders';

jest.mock('expo-router', () => ({
  Link: ({ children }) => { const { Text } = require('react-native'); return <Text>{children}</Text>; },
  useLocalSearchParams: () => ({ id: '1' }),
  useRouter: () => ({ canGoBack: () => false, back: jest.fn(), replace: jest.fn() }),
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }) => { const { View } = require('react-native'); return <View>{children}</View>; },
}));
jest.mock('../api/spots', () => ({ getSpot: jest.fn() }));
jest.mock('../api/busyness', () => ({ getBusynessSummary: jest.fn() }));
jest.mock('../api/favorites', () => ({
  addFavorite: jest.fn(),
  getFavorite: jest.fn(),
  removeFavorite: jest.fn(),
  setOpeningReminderEnabled: jest.fn(),
}));
jest.mock('../lib/checkin', () => ({ checkInAtSpot: jest.fn() }));
// Covered by its own tests in study-circles-test.jsx.
jest.mock('../components/SpotSessionsCard', () => () => null);
jest.mock('../components/SpotPhotosCard', () => () => null);
jest.mock('../lib/reminders', () => ({
  REMINDER_LEAD_MINUTES: 15,
  remindersSupported: true,
  enableOpeningReminder: jest.fn(),
  disableOpeningReminder: jest.fn(),
  syncOpeningReminder: jest.fn(),
}));

const SPOT = {
  id: 1,
  name: 'Rivera Library',
  latitude: '33.974100',
  longitude: '-117.328200',
  hours_status: 'scheduled',
  timezone: 'America/Los_Angeles',
  opening_hours: [{ weekday: 0, opens_at: '08:00:00', closes_at: '17:00:00', closes_next_day: false }],
};
const FAVORITE = { spot: { id: 1, name: 'Rivera Library' }, opening_reminder_enabled: false, created_at: '2026-11-13T21:05:00Z' };
const BUSY = { level: 'packed', label: 'Packed', reportedAt: new Date(), recentCount: 2, counts: { empty: 0, some_seats: 0, packed: 2 } };

beforeEach(() => {
  jest.clearAllMocks();
  getSpot.mockResolvedValue(SPOT);
  getBusynessSummary.mockResolvedValue(BUSY);
  getFavorite.mockResolvedValue(FAVORITE);
  syncOpeningReminder.mockResolvedValue({ on: false, missing: false });
  disableOpeningReminder.mockResolvedValue(undefined);
});

it('still shows the spot and busyness when the favorite fails to load', async () => {
  getFavorite.mockRejectedValue(new Error('offline'));

  await render(<SpotDetailScreen />);

  expect(await screen.findByText('Could not load your favorite and reminder settings for this spot.')).toBeOnTheScreen();
  expect(screen.getByText('Right now: Packed')).toBeOnTheScreen();
  expect(screen.queryByText('Could not load this spot.')).toBeNull();
  expect(screen.getByLabelText('Save to favorites')).toBeDisabled();
  expect(screen.getByLabelText('Remind me when this spot opens')).toHaveProp('disabled', true);
});

it('still shows the spot and favorite when busyness fails to load', async () => {
  getBusynessSummary.mockRejectedValue(new Error('offline'));
  getFavorite.mockResolvedValue({ ...FAVORITE });

  await render(<SpotDetailScreen />);

  expect(await screen.findByText("Couldn't load how busy it is right now. You can still check in.")).toBeOnTheScreen();
  expect(screen.getByLabelText('Remove from favorites')).toBeEnabled();
});

it("syncs this phone's reminder with the account setting", async () => {
  getFavorite.mockResolvedValue({ ...FAVORITE, opening_reminder_enabled: true });
  syncOpeningReminder.mockResolvedValue({ on: true, missing: false });

  await render(<SpotDetailScreen />);

  expect(await screen.findByLabelText('Remind me when this spot opens')).toHaveProp('value', true);
  expect(syncOpeningReminder).toHaveBeenCalledWith(SPOT, true);
});

it("explains a reminder the account has but this phone couldn't set up", async () => {
  getFavorite.mockResolvedValue({ ...FAVORITE, opening_reminder_enabled: true });
  syncOpeningReminder.mockResolvedValue({ on: false, missing: true });

  await render(<SpotDetailScreen />);

  expect(await screen.findByText(/isn't set up on this phone/)).toBeOnTheScreen();
  expect(screen.getByLabelText('Remind me when this spot opens')).toHaveProp('value', false);
});

it('cancels the new local reminder if saving it to the account fails', async () => {
  enableOpeningReminder.mockResolvedValue({ ok: true, count: 1 });
  setOpeningReminderEnabled.mockRejectedValue(new Error('offline'));

  await render(<SpotDetailScreen />);
  const toggle = await screen.findByLabelText('Remind me when this spot opens');
  await fireEvent(toggle, 'valueChange', true);

  expect(await screen.findByText('Could not update the reminder. Please try again.')).toBeOnTheScreen();
  expect(disableOpeningReminder).toHaveBeenCalledWith(1);
  expect(toggle).toHaveProp('value', false);
});

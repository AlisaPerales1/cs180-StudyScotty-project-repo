import { fireEvent, render, screen } from '@testing-library/react-native';
import SessionsScreen from '../app/sessions';
import SessionDetailScreen from '../app/sessions/[id]';
import NewSessionScreen from '../app/sessions/new';
import SpotSessionsCard from '../components/SpotSessionsCard';
import { apiGet, apiPost } from '../api/client';

const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true };
let mockParams = {};

jest.mock('../api/client', () => ({ apiGet: jest.fn(), apiPost: jest.fn() }));
jest.mock('expo-router', () => ({
  Link: ({ children }) => { const { Text } = require('react-native'); return <Text>{children}</Text>; },
  useLocalSearchParams: () => mockParams,
  useRouter: () => mockRouter,
  useFocusEffect: (callback) => require('react').useEffect(callback, [callback]),
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }) => { const { View } = require('react-native'); return <View>{children}</View>; },
}));

const soon = (minutes) => new Date(Date.now() + minutes * 60000).toISOString();
const page = (results) => ({ count: results.length, next: null, previous: null, results });
const session = (overrides = {}) => ({
  id: 1,
  title: 'CS 180 at Rivera Library',
  course: { code: 'CS 180' },
  spot: { id: 1, name: 'Rivera Library' },
  host: { username: 'scotty' },
  starts_at: soon(-30),
  ends_at: soon(30),
  capacity: 4,
  going_count: 2,
  status: 'in_progress',
  cancellation_reason: '',
  is_host: false,
  my_rsvp: null,
  attendees: [{ username: 'scotty' }, { username: 'river' }],
  ...overrides,
});

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = {};
});

describe('Study Circles list', () => {
  it('groups sessions happening now and upcoming', async () => {
    apiGet.mockResolvedValue(page([
      session(),
      session({ id: 2, title: 'MATH 9A at Orbach Science Library', status: 'upcoming', starts_at: soon(60), ends_at: soon(120), is_host: true }),
    ]));

    await render(<SessionsScreen />);

    expect(await screen.findByText('Happening now')).toBeOnTheScreen();
    expect(screen.getByText('Upcoming')).toBeOnTheScreen();
    expect(screen.getByText('CS 180 at Rivera Library ›')).toBeOnTheScreen();
    expect(screen.getByText("You're hosting")).toBeOnTheScreen();
    expect(apiGet).toHaveBeenCalledWith('study-sessions/');
  });

  it('switches to my sessions', async () => {
    apiGet.mockResolvedValue(page([]));
    await render(<SessionsScreen />);

    await fireEvent.press(await screen.findByText('My sessions'));

    expect(apiGet).toHaveBeenLastCalledWith('study-sessions/?mine=true');
    expect(await screen.findByText("You aren't hosting or going to any sessions yet.")).toBeOnTheScreen();
  });

  it('opens the host form', async () => {
    apiGet.mockResolvedValue(page([]));
    await render(<SessionsScreen />);

    await fireEvent.press(screen.getByText('Host a session'));

    expect(mockRouter.push).toHaveBeenCalledWith('/sessions/new');
  });
});

describe('session page', () => {
  beforeEach(() => { mockParams = { id: '1' }; });

  it('shows who is going and lets a student join', async () => {
    apiGet.mockResolvedValue(session());
    apiPost.mockResolvedValue(session({ going_count: 3, my_rsvp: 'going', attendees: [{ username: 'scotty' }, { username: 'river' }, { username: 'me' }] }));

    await render(<SessionDetailScreen />);
    expect(await screen.findByText("Who's going · 2 of 4 going")).toBeOnTheScreen();
    expect(screen.getByText('@scotty (host)')).toBeOnTheScreen();

    await fireEvent.press(screen.getByText('Join session'));

    expect(apiPost).toHaveBeenCalledWith('study-sessions/1/join/', {});
    expect(await screen.findByText("You're going! See you there.")).toBeOnTheScreen();
    expect(screen.getByText('Leave session')).toBeOnTheScreen();
  });

  it('says when a session is full instead of offering to join', async () => {
    apiGet.mockResolvedValue(session({ going_count: 4 }));

    await render(<SessionDetailScreen />);

    expect(await screen.findByText('This session is full.')).toBeOnTheScreen();
    expect(screen.queryByText('Join session')).toBeNull();
  });

  it('shows the server error when joining fails', async () => {
    apiGet.mockResolvedValue(session());
    apiPost.mockRejectedValue(new Error('This session is full.'));

    await render(<SessionDetailScreen />);
    await fireEvent.press(await screen.findByText('Join session'));

    expect(await screen.findByText('This session is full.')).toBeOnTheScreen();
  });

  it('lets the host cancel after confirming, and hides reporting', async () => {
    apiGet.mockResolvedValue(session({ is_host: true, my_rsvp: 'going' }));
    apiPost.mockResolvedValue(session({ is_host: true, my_rsvp: 'going', status: 'cancelled', cancellation_reason: 'host_cancelled' }));

    await render(<SessionDetailScreen />);
    expect(screen.queryByText('Report session')).toBeNull();
    await fireEvent.press(await screen.findByText('Cancel session'));
    expect(apiPost).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText('Yes, cancel session'));

    expect(apiPost).toHaveBeenCalledWith('study-sessions/1/cancel/', {});
    expect(await screen.findByText('The host cancelled this session.')).toBeOnTheScreen();
    expect(screen.queryByText('Cancel session')).toBeNull();
  });

  it('shows a moderator cancellation without actions', async () => {
    apiGet.mockResolvedValue(session({ status: 'cancelled', cancellation_reason: 'admin_report' }));

    await render(<SessionDetailScreen />);

    expect(await screen.findByText('This session was cancelled by a moderator.')).toBeOnTheScreen();
    expect(screen.queryByText('Join session')).toBeNull();
    expect(screen.queryByText('Report session')).toBeNull();
  });
});

describe('host form', () => {
  beforeEach(() => {
    apiGet.mockResolvedValue(page([
      { id: 1, name: 'Rivera Library', latitude: '33.974100', longitude: '-117.328200' },
      { id: 2, name: 'Orbach Science Library', latitude: '33.974500', longitude: '-117.325600' },
    ]));
  });

  it('lists spots from the server', async () => {
    await render(<NewSessionScreen />);

    expect(await screen.findByText('Orbach Science Library')).toBeOnTheScreen();
    expect(apiGet).toHaveBeenCalledWith('spots/');
  });

  it('ignores a preset spot that does not exist', async () => {
    mockParams = { spot: '99' };
    await render(<NewSessionScreen />);
    await screen.findByText('Rivera Library');
    await fireEvent.changeText(screen.getByLabelText('Course code'), 'CS 180');
    await fireEvent.press(screen.getByText('Create session'));

    expect(screen.getByText('Choose a spot.')).toBeOnTheScreen();
    expect(apiPost).not.toHaveBeenCalled();
  });

  it('creates a session with the chosen spot, course, time, and size', async () => {
    mockParams = { spot: '2' };
    apiPost.mockResolvedValue(session({ id: 12 }));

    await render(<NewSessionScreen />);
    expect((await screen.findByText('Orbach Science Library'))).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText('Course code'), ' cs180 ');
    await fireEvent.press(screen.getByText('In 30 min'));
    await fireEvent.press(screen.getByText('2 hr'));
    await fireEvent.press(screen.getByText('+'));
    await fireEvent.press(screen.getByText('Create session'));

    const [path, body] = apiPost.mock.calls[0];
    expect(path).toBe('study-sessions/');
    expect(body).toMatchObject({ spot: 2, course_code: 'cs180', capacity: 5 });
    const minutesAway = (new Date(body.starts_at).getTime() - Date.now()) / 60000;
    expect(minutesAway).toBeGreaterThan(28);
    expect(minutesAway).toBeLessThan(31);
    expect(new Date(body.ends_at).getTime() - new Date(body.starts_at).getTime()).toBe(120 * 60000);
    expect(mockRouter.replace).toHaveBeenCalledWith('/sessions/12');
  });

  it('needs a spot before submitting', async () => {
    await render(<NewSessionScreen />);
    await fireEvent.changeText(screen.getByLabelText('Course code'), 'CS 180');
    await fireEvent.press(screen.getByText('Create session'));

    expect(screen.getByText('Choose a spot.')).toBeOnTheScreen();
    expect(apiPost).not.toHaveBeenCalled();
  });

  it('shows server validation errors', async () => {
    mockParams = { spot: '1' };
    apiPost.mockRejectedValue(new Error('course_code: Enter a course code like CS 180.'));

    await render(<NewSessionScreen />);
    await fireEvent.changeText(screen.getByLabelText('Course code'), 'chemistry');
    await fireEvent.press(screen.getByText('Create session'));

    expect(await screen.findByText('course_code: Enter a course code like CS 180.')).toBeOnTheScreen();
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });
});

describe('spot page sessions', () => {
  it("lists the spot's sessions and links to hosting one there", async () => {
    apiGet.mockResolvedValue(page([session()]));

    await render(<SpotSessionsCard spotId={1} />);

    expect(await screen.findByText('CS 180 ›')).toBeOnTheScreen();
    expect(screen.getByText('Host a session here ›')).toBeOnTheScreen();
    expect(apiGet).toHaveBeenCalledWith('study-sessions/?spot=1');
  });

  it('says when nothing is planned', async () => {
    apiGet.mockResolvedValue(page([]));

    await render(<SpotSessionsCard spotId={1} />);

    expect(await screen.findByText('No sessions planned here yet.')).toBeOnTheScreen();
  });
});

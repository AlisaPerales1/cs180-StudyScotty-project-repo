import { fireEvent, render, screen } from '@testing-library/react-native';
import ReportScreen from '../app/report';
import AdminReportsScreen from '../app/admin-reports';
import { apiGet, apiPost } from '../api/client';

jest.mock('../api/client', () => ({ apiGet: jest.fn(), apiPost: jest.fn() }));
jest.mock('expo-router', () => ({
  Link: ({ children }) => { const { Text } = require('react-native'); return <Text>{children}</Text>; },
  useLocalSearchParams: () => ({}),
  useFocusEffect: (callback) => require('react').useEffect(callback, [callback]),
}));

const page = (results) => ({ count: results.length, next: null, previous: null, results });
const report = {
  id: 7, reporter_id: 2, reporter_username: 'reporter', target_id: 3,
  target_type: 'user', target_name: '@student', session_status: null,
  reason: 'Harassment', details: 'Repeated messages', status: 'pending',
  created_at: '2026-12-02T12:00:00Z', reviewed_at: null, reviewed_by: null,
  review_action: '', review_note: '', account_action_id: null,
};

beforeEach(() => {
  jest.clearAllMocks();
  apiGet.mockImplementation(async (path) => {
    if (path === 'moderation/access/') return { user_id: 2, username: 'reporter', is_staff: true };
    if (path.startsWith('moderation/report-targets/users/')) return page([{ id: 3, username: 'student' }]);
    if (path.startsWith('moderation/reports/')) return page([report]);
    return page([]);
  });
});

it('submits the selected real user and context without a client-supplied reporter', async () => {
  apiPost.mockResolvedValue({ id: 7, status: 'pending' });
  await render(<ReportScreen />);
  await fireEvent.press(screen.getByText('@student'));
  await fireEvent.changeText(screen.getByLabelText('Report reason'), 'Harassment');
  await fireEvent.changeText(screen.getByLabelText('Report details'), 'Repeated messages');
  await fireEvent.press(screen.getByText('Submit report'));
  expect(apiPost).toHaveBeenCalledWith('moderation/reports/', {
    target_type: 'user', target_id: 3, reason: 'Harassment', details: 'Repeated messages',
  });
  expect(screen.getByText('Report #7 submitted for review.')).toBeOnTheScreen();
});

it('denies nonstaff access before fetching private report data', async () => {
  apiGet.mockResolvedValue({ user_id: 2, username: 'reporter', is_staff: false });
  await render(<AdminReportsScreen />);
  expect(screen.getByText('Only staff can access moderation.')).toBeOnTheScreen();
  expect(apiGet).toHaveBeenCalledTimes(1);
  expect(apiGet).toHaveBeenCalledWith('moderation/access/');
});

it('reviews a user report through a confirmed ban and displays the saved audit link', async () => {
  apiPost.mockResolvedValue({ ...report, status: 'reviewed', review_action: 'ban', review_note: 'Evidence checked',
    reviewed_by: 'moderator', reviewed_at: '2026-12-02T13:00:00Z', account_action_id: 9 });
  await render(<AdminReportsScreen />);
  await fireEvent.press(screen.getByLabelText('View report 7 about @student'));
  await fireEvent.changeText(screen.getByLabelText('Report review reason'), 'Evidence checked');
  await fireEvent.press(screen.getByText('Ban reported user'));
  expect(apiPost).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText('Confirm action'));
  expect(apiPost).toHaveBeenCalledWith('moderation/reports/7/review/', { action: 'ban', note: 'Evidence checked' });
  expect(screen.getByText('Linked account action #9')).toBeOnTheScreen();
  expect(screen.queryByText('Ban reported user')).toBeNull();
});

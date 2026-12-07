import { Text } from 'react-native';
import { renderRouter, screen } from 'expo-router/testing-library';
import RootLayout from '../app/_layout';
import Index from '../app/index';
import LoginScreen from '../app/login';
import { getAccessToken } from '../api/tokenStorage';

jest.mock('../lib/reminders', () => ({ configureNotifications: jest.fn() }));
jest.mock('expo-status-bar', () => ({
  ...jest.requireActual('expo-status-bar'),
  StatusBar: () => null,
}));
jest.mock('../api/tokenStorage', () => ({ getAccessToken: jest.fn().mockResolvedValue(null) }));
jest.mock('../api/moderation', () => ({ getModerationAccess: jest.fn().mockResolvedValue({ is_staff: true }) }));

const Placeholder = () => <Text>Private screen</Text>;

it.each(['/', '/login', '/discovery'])(
  'opens the login form from %s without a stored session', async (initialUrl) => {
    await renderRouter({
      _layout: RootLayout,
      index: Index,
      login: LoginScreen,
      signup: Placeholder,
      'link-google': Placeholder,
      discovery: Placeholder,
      sessions: Placeholder,
      profile: Placeholder,
      admin: Placeholder,
      report: Placeholder,
      'admin-reports': Placeholder,
      'spots/[id]/index': Placeholder,
      'spots/[id]/reviews': Placeholder,
      'spots/[id]/photo': Placeholder,
      'sessions/new': Placeholder,
      'sessions/[id]': Placeholder,
    }, { initialUrl });

    expect(screen).toHavePathname('/login');
    expect(screen.getByPlaceholderText('UCR Email')).toBeOnTheScreen();
  },
);

it.each(['/report', '/admin-reports'])(
  'keeps the hidden reporting route %s reachable when signed in', async (initialUrl) => {
    jest.mocked(getAccessToken).mockResolvedValue('demo-token');
    await renderRouter({
      _layout: RootLayout,
      index: Index,
      login: LoginScreen,
      signup: Placeholder,
      'link-google': Placeholder,
      discovery: Placeholder,
      sessions: Placeholder,
      profile: Placeholder,
      admin: Placeholder,
      report: Placeholder,
      'admin-reports': Placeholder,
      'spots/[id]/index': Placeholder,
      'spots/[id]/reviews': Placeholder,
      'spots/[id]/photo': Placeholder,
      'sessions/new': Placeholder,
      'sessions/[id]': Placeholder,
    }, { initialUrl });

    expect(screen).toHavePathname(initialUrl);
    expect(screen.getByText('Private screen')).toBeOnTheScreen();
  },
);

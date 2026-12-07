import { apiGet, apiPost } from '../client';
import {
  cancelSession,
  createSession,
  getSession,
  joinSession,
  leaveSession,
  listSessions,
  sessionListPath,
} from '../sessions';

jest.mock('../client', () => ({ apiGet: jest.fn(), apiPost: jest.fn() }));

beforeEach(() => jest.clearAllMocks());

describe('sessionListPath', () => {
  it('builds the list path with optional filters', () => {
    expect(sessionListPath()).toBe('study-sessions/');
    expect(sessionListPath({ mine: true })).toBe('study-sessions/?mine=true');
    expect(sessionListPath({ spotId: 3, status: 'in_progress' })).toBe('study-sessions/?spot=3&status=in_progress');
  });
});

it('lists the first page of sessions', async () => {
  apiGet.mockResolvedValue({ count: 1, next: null, previous: null, results: [{ id: 1 }] });

  await expect(listSessions({ spotId: 2 })).resolves.toEqual([{ id: 1 }]);
  expect(apiGet).toHaveBeenCalledWith('study-sessions/?spot=2');
});

it('loads one session', async () => {
  apiGet.mockResolvedValue({ id: 5 });

  await expect(getSession(5)).resolves.toEqual({ id: 5 });
  expect(apiGet).toHaveBeenCalledWith('study-sessions/5/');
});

describe('createSession', () => {
  const input = { spot: 1, course_code: '  cs180 ', starts_at: 'a', ends_at: 'b', capacity: 4 };

  it('posts the session with a trimmed course code', async () => {
    apiPost.mockResolvedValue({ id: 9 });

    await expect(createSession(input)).resolves.toEqual({ id: 9 });
    expect(apiPost).toHaveBeenCalledWith('study-sessions/', { ...input, course_code: 'cs180' });
  });

  it('asks for a course code without calling the server', async () => {
    await expect(createSession({ ...input, course_code: '   ' })).rejects.toThrow('Enter a course code');
    expect(apiPost).not.toHaveBeenCalled();
  });
});

it('joins, leaves, and cancels through their own routes', async () => {
  apiPost.mockResolvedValue({ id: 4 });

  await joinSession(4);
  await leaveSession(4);
  await cancelSession(4);

  expect(apiPost.mock.calls).toEqual([
    ['study-sessions/4/join/', {}],
    ['study-sessions/4/leave/', {}],
    ['study-sessions/4/cancel/', {}],
  ]);
});

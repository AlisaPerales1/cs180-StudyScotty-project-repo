import { deletePhoto, listPhotos, uploadPhoto } from '../photos';
import { getAccessToken } from '../tokenStorage';

jest.mock('expo-router', () => ({ router: { replace: jest.fn() } }));
jest.mock('../tokenStorage', () => ({ clearTokens: jest.fn(), getAccessToken: jest.fn() }));

const reply = (status, data) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: () => (data === undefined ? '' : 'application/json') },
  json: async () => data,
  text: async () => '',
});

const PHOTO = {
  id: 3, spot: 1, url: 'http://192.168.86.97:8000/media/spot_photos/1/a.jpg', caption: 'Window seats',
  latitude: '33.974150', longitude: '-117.328200', distance_meters: 6,
  uploader: { username: 'scotty' }, is_mine: true, created_at: '2026-12-06T18:00:00Z',
};

beforeEach(() => {
  jest.clearAllMocks();
  global.fetch = jest.fn();
  getAccessToken.mockResolvedValue('stored-access');
});

it('lists the first page of photos', async () => {
  fetch.mockResolvedValue(reply(200, { count: 1, next: null, previous: null, results: [PHOTO] }));

  await expect(listPhotos(1)).resolves.toEqual({ photos: [PHOTO], total: 1 });
  expect(fetch.mock.calls[0][0]).toMatch(/\/spots\/1\/photos\/$/);
});

it('uploads the photo as multipart form data with its geotag', async () => {
  fetch.mockResolvedValue(reply(201, PHOTO));

  const photo = await uploadPhoto(1, {
    uri: 'file:///cache/camera/abc.jpg',
    caption: '  Window seats ',
    position: { latitude: 33.97415, longitude: -117.3282, accuracy: 12 },
  });

  expect(photo).toEqual(PHOTO);
  const [url, options] = fetch.mock.calls[0];
  expect(url).toMatch(/\/spots\/1\/photos\/$/);
  expect(options.method).toBe('POST');
  // fetch must add the multipart boundary itself.
  expect(options.headers['Content-Type']).toBeUndefined();
  expect(options.headers.Authorization).toBe('Bearer stored-access');
  const form = options.body;
  expect(form).toBeInstanceOf(FormData);
  expect(form.get('caption')).toBe('Window seats');
  expect(form.get('latitude')).toBe('33.97415');
  expect(form.get('longitude')).toBe('-117.3282');
  expect(form.get('accuracy')).toBe('12');
  expect(form.get('photo')).toBeTruthy();
});

it('shows server errors, like being too far away', async () => {
  fetch.mockResolvedValue(reply(400, { location: ['You are about 800 m from this spot. Move within 100 m to add a photo.'] }));

  await expect(uploadPhoto(1, { uri: 'file:///a.jpg', position: { latitude: 33.98, longitude: -117.33 } }))
    .rejects.toThrow('location: You are about 800 m from this spot. Move within 100 m to add a photo.');
});

it('deletes a photo', async () => {
  fetch.mockResolvedValue(reply(204));

  await deletePhoto(1, 3);

  expect(fetch.mock.calls[0][0]).toMatch(/\/spots\/1\/photos\/3\/$/);
  expect(fetch.mock.calls[0][1].method).toBe('DELETE');
});

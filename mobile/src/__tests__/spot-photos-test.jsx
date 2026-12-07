import { fireEvent, render, screen } from '@testing-library/react-native';
import SpotPhotoScreen from '../app/spots/[id]/photo';
import SpotPhotosCard from '../components/SpotPhotosCard';
import { apiDelete, apiGet, apiPostForm } from '../api/client';
import { getCheckInPosition } from '../lib/checkin';

const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true };
const mockTakePicture = jest.fn();
let mockPermission = { granted: true, canAskAgain: true };
const mockRequestPermission = jest.fn();

jest.mock('../api/client', () => ({ apiGet: jest.fn(), apiPostForm: jest.fn(), apiDelete: jest.fn() }));
jest.mock('../lib/checkin', () => ({ getCheckInPosition: jest.fn() }));
jest.mock('expo-router', () => ({
  Link: ({ children }) => { const { Text } = require('react-native'); return <Text>{children}</Text>; },
  useLocalSearchParams: () => ({ id: '1' }),
  useRouter: () => mockRouter,
  useFocusEffect: (callback) => require('react').useEffect(callback, [callback]),
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }) => { const { View } = require('react-native'); return <View>{children}</View>; },
}));
jest.mock('expo-camera', () => {
  const React = require('react');
  const { View } = require('react-native');
  const CameraView = React.forwardRef(function MockCameraView({ onCameraReady }, ref) {
    React.useImperativeHandle(ref, () => ({ takePictureAsync: mockTakePicture }));
    React.useEffect(() => { onCameraReady?.(); }, [onCameraReady]);
    return <View testID="camera" />;
  });
  return { CameraView, useCameraPermissions: () => [mockPermission, mockRequestPermission] };
});

const SPOT = { id: 1, name: 'Rivera Library', latitude: '33.974100', longitude: '-117.328200' };
const PHOTO = {
  id: 3, spot: 1, url: 'http://host/media/spot_photos/1/a.jpg', caption: 'Window seats',
  latitude: '33.974150', longitude: '-117.328200', distance_meters: 6,
  uploader: { username: 'scotty' }, is_mine: true, created_at: new Date().toISOString(),
};
const page = (results) => ({ count: results.length, next: null, previous: null, results });

beforeEach(() => {
  jest.clearAllMocks();
  mockPermission = { granted: true, canAskAgain: true };
});

describe('spot photos card', () => {
  it('shows photos with who took them and where', async () => {
    apiGet.mockResolvedValue(page([PHOTO, { ...PHOTO, id: 4, caption: '', is_mine: false, uploader: { username: 'river' } }]));

    await render(<SpotPhotosCard spotId={1} />);

    expect(await screen.findByText('Photos · 2')).toBeOnTheScreen();
    expect(screen.getByText('Window seats')).toBeOnTheScreen();
    expect(screen.getAllByText('Taken 6 m from the spot')).toHaveLength(2);
    expect(screen.getByText('@river · just now')).toBeOnTheScreen();
    expect(screen.getAllByText('Delete')).toHaveLength(1);
    expect(screen.getByText('Add a photo ›')).toBeOnTheScreen();
    expect(apiGet).toHaveBeenCalledWith('spots/1/photos/');
  });

  it('deletes your own photo after confirming', async () => {
    apiGet.mockResolvedValue(page([PHOTO]));
    apiDelete.mockResolvedValue({});
    await render(<SpotPhotosCard spotId={1} />);

    await fireEvent.press(await screen.findByText('Delete'));
    expect(apiDelete).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText('Yes, delete'));

    expect(apiDelete).toHaveBeenCalledWith('spots/1/photos/3/');
    expect(await screen.findByText('Photo deleted.')).toBeOnTheScreen();
    expect(screen.getByText('No photos yet. Add one while you’re here.'.replace('’', "'"))).toBeOnTheScreen();
  });
});

describe('add a photo', () => {
  beforeEach(() => {
    apiGet.mockResolvedValue(SPOT);
    mockTakePicture.mockResolvedValue({ uri: 'file:///cache/shot.jpg', width: 1000, height: 750, format: 'jpg' });
  });

  it('tags the photo with where it was taken and uploads it', async () => {
    getCheckInPosition.mockResolvedValue({ ok: true, position: { latitude: 33.97415, longitude: -117.3282, accuracy: 8 } });
    apiPostForm.mockResolvedValue(PHOTO);
    await render(<SpotPhotoScreen />);

    await fireEvent.press(await screen.findByText('Take photo'));
    expect(await screen.findByText('Tagged 6 m from the spot.')).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText('Caption'), 'Window seats');
    await fireEvent.press(screen.getByText('Upload photo'));

    const [path, form] = apiPostForm.mock.calls[0];
    expect(path).toBe('spots/1/photos/');
    expect(form.get('caption')).toBe('Window seats');
    expect(form.get('latitude')).toBe('33.97415');
    expect(mockRouter.replace).toHaveBeenCalledWith('/spots/1');
  });

  it('will not upload a photo taken too far away', async () => {
    getCheckInPosition.mockResolvedValue({ ok: true, position: { latitude: 33.9814, longitude: -117.3275, accuracy: 5 } });
    await render(<SpotPhotoScreen />);

    await fireEvent.press(await screen.findByText('Take photo'));

    expect(await screen.findByText(/taken about 8\d\d m away\. Get within 100 m/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Upload photo'));
    expect(apiPostForm).not.toHaveBeenCalled();
  });

  it('explains when location is off', async () => {
    getCheckInPosition.mockResolvedValue({ ok: false, reason: 'permission_denied' });
    await render(<SpotPhotoScreen />);

    await fireEvent.press(await screen.findByText('Take photo'));

    expect(await screen.findByText(/Location access is off/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Retake'));
    expect(screen.getByText('Take photo')).toBeOnTheScreen();
  });

  it('asks for camera access', async () => {
    mockPermission = { granted: false, canAskAgain: true };
    await render(<SpotPhotoScreen />);

    await fireEvent.press(await screen.findByText('Allow camera'));

    expect(mockRequestPermission).toHaveBeenCalled();
  });
});

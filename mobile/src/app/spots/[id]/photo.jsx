import { CameraView, useCameraPermissions } from 'expo-camera';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { CAPTION_MAX_LENGTH, uploadPhoto } from '../../../api/photos';
import { getSpot } from '../../../api/spots';
import ActionButton from '../../../components/ActionButton';
import Screen from '../../../components/Screen';
import { getCheckInPosition } from '../../../lib/checkin';
import { CHECK_IN_RADIUS_METERS, checkProximity } from '../../../lib/proximity';

/**
 * @typedef {{
 *   uri: string,
 *   position: import('../../../lib/proximity').Position | null,
 *   locationProblem: 'permission_denied' | 'location_unavailable' | null,
 * }} Shot
 */

const LOCATION_PROBLEMS = {
  permission_denied: 'Location access is off for StudyScotty. Photos are tagged with where they were taken, so turn it on in Settings.',
  location_unavailable: "Couldn't get your location. Move somewhere with a clearer signal and retake the photo.",
};

/** Take a photo at a spot, tag it with the phone's location, and upload it. */
export default function SpotPhotoScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams();
  const spotId = Number(Array.isArray(id) ? id[0] : id);
  const camera = useRef(/** @type {CameraView | null} */ (null));
  const [permission, requestPermission] = useCameraPermissions();

  const [spot, setSpot] = useState(/** @type {import('../../../api/spots').Spot | null} */ (null));
  const [loadError, setLoadError] = useState('');
  const [cameraReady, setCameraReady] = useState(false);
  const [taking, setTaking] = useState(false);
  const [shot, setShot] = useState(/** @type {Shot | null} */ (null));
  const [caption, setCaption] = useState('');
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  // Tab screens stay mounted: start fresh each time this screen opens.
  useFocusEffect(useCallback(() => {
    let active = true;
    setShot(null);
    setCaption('');
    setError('');
    setLoadError('');
    setCameraReady(false);
    setSpot((current) => (current?.id === spotId ? current : null));
    getSpot(spotId)
      .then((data) => { if (active) setSpot(data); })
      .catch((err) => { if (active) setLoadError(err.message || 'Could not load this spot.'); });
    return () => { active = false; };
  }, [spotId]));

  const goBack = () => (router.canGoBack() ? router.back() : router.replace(`/spots/${spotId}`));

  const takePhoto = async () => {
    if (!camera.current || !spot) return;
    setTaking(true);
    setError('');
    try {
      // The location is read as the photo is taken; that's the photo's geotag.
      const [picture, located] = await Promise.all([
        camera.current.takePictureAsync({ quality: 0.5 }),
        getCheckInPosition(spot),
      ]);
      setShot({
        uri: picture.uri,
        position: 'position' in located ? located.position : null,
        locationProblem: 'reason' in located ? located.reason : null,
      });
    } catch {
      setError('Could not take the photo. Please try again.');
    } finally {
      setTaking(false);
    }
  };

  const proximity = shot?.position && spot ? checkProximity(shot.position, spot) : null;
  const canUpload = !!(shot?.position && proximity?.within) && !uploading;

  const upload = async () => {
    if (!shot?.position) return;
    setUploading(true);
    setError('');
    try {
      await uploadPhoto(spotId, { uri: shot.uri, caption, position: shot.position });
      router.replace(`/spots/${spotId}`);
    } catch (err) {
      setError(err.message || 'Could not upload the photo. Please try again.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <Screen title="Add a photo" subtitle={spot ? spot.name : undefined}>
      <Pressable accessibilityRole="link" onPress={goBack}>
        <Text style={styles.link}>‹ Back</Text>
      </Pressable>

      {loadError && !spot ? (
        <Text style={styles.error}>{loadError}</Text>
      ) : !spot || !permission ? (
        <ActivityIndicator accessibilityLabel="Loading camera" />
      ) : !permission.granted ? (
        <View style={styles.card}>
          <Text>StudyScotty needs the camera to take a photo of this spot.</Text>
          {permission.canAskAgain ? (
            <ActionButton title="Allow camera" onPress={requestPermission} />
          ) : (
            <Text style={styles.muted}>Camera access is off. Turn it on for StudyScotty in Settings.</Text>
          )}
        </View>
      ) : !shot ? (
        <>
          <View style={styles.frame}>
            <CameraView
              ref={camera}
              style={StyleSheet.absoluteFill}
              facing="back"
              onCameraReady={() => setCameraReady(true)}
            />
          </View>
          <Text style={styles.muted}>
            Photos are tagged with where you took them. Be within {CHECK_IN_RADIUS_METERS} m of the spot.
          </Text>
          <ActionButton
            title={taking ? 'Taking photo…' : 'Take photo'}
            onPress={takePhoto}
            disabled={!cameraReady || taking}
          />
        </>
      ) : (
        <>
          <Image source={{ uri: shot.uri }} style={styles.preview} accessibilityLabel="Photo you just took" />
          {shot.locationProblem ? (
            <Text style={styles.error}>{LOCATION_PROBLEMS[shot.locationProblem]}</Text>
          ) : proximity && !proximity.within ? (
            <Text style={styles.error}>
              {`This photo was taken about ${proximity.distanceMeters} m away. Get within ${CHECK_IN_RADIUS_METERS} m of the spot and retake it.`}
            </Text>
          ) : proximity ? (
            <Text style={styles.ok}>Tagged {proximity.distanceMeters} m from the spot.</Text>
          ) : null}
          <TextInput
            accessibilityLabel="Caption"
            placeholder="Add a caption (optional)"
            maxLength={CAPTION_MAX_LENGTH}
            value={caption}
            onChangeText={setCaption}
            editable={!uploading}
            style={styles.input}
          />
          {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
          <ActionButton title={uploading ? 'Uploading…' : 'Upload photo'} onPress={upload} disabled={!canUpload} />
          <ActionButton title="Retake" variant="secondary" onPress={() => { setShot(null); setError(''); setCameraReady(false); }} disabled={uploading} />
        </>
      )}
      {error && !shot ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  link: { color: '#2463a0', fontSize: 16, fontWeight: '600' },
  card: { padding: 20, gap: 12, backgroundColor: 'white', borderRadius: 16 },
  frame: { height: 420, borderRadius: 16, overflow: 'hidden', backgroundColor: '#142d4e' },
  preview: { width: '100%', height: 420, borderRadius: 16, backgroundColor: '#e5edf6' },
  input: { borderWidth: 1, borderColor: '#c9d3df', borderRadius: 10, padding: 12, fontSize: 16, backgroundColor: 'white' },
  muted: { color: '#7a8797' },
  ok: { color: '#1e7d4f', fontWeight: '600' },
  error: { color: '#c0392b' },
});

import { Link, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { deletePhoto, listPhotos } from '../api/photos';
import { formatTimeAgo } from '../lib/busyness';

/**
 * A spot's geotagged photos, newest first, with a link to add one. Reloads
 * whenever the spot page is focused, so a new upload shows up on return.
 * @param {{ spotId: number }} props
 */
export default function SpotPhotosCard({ spotId }) {
  const [photos, setPhotos] = useState(/** @type {import('../api/photos').SpotPhoto[] | null} */ (null));
  const [total, setTotal] = useState(0);
  const [error, setError] = useState('');
  const [confirmingId, setConfirmingId] = useState(/** @type {number | null} */ (null));
  const [deleting, setDeleting] = useState(false);
  const [message, setMessage] = useState('');

  const load = useCallback(() => {
    let active = true;
    setError('');
    setConfirmingId(null);
    listPhotos(spotId)
      .then((data) => { if (active) { setPhotos(data.photos); setTotal(data.total); } })
      .catch((err) => { if (active) setError(err.message || 'Could not load photos.'); });
    return () => { active = false; };
  }, [spotId]);

  useFocusEffect(load);

  /** @param {number} photoId */
  const remove = async (photoId) => {
    setDeleting(true);
    setMessage('');
    try {
      await deletePhoto(spotId, photoId);
      setPhotos((current) => (current ?? []).filter((photo) => photo.id !== photoId));
      setTotal((value) => Math.max(0, value - 1));
      setMessage('Photo deleted.');
    } catch (err) {
      setMessage(err.message || 'Could not delete the photo. Please try again.');
    } finally {
      setDeleting(false);
      setConfirmingId(null);
    }
  };

  return (
    <View style={styles.card}>
      <Text style={styles.heading}>{total ? `Photos · ${total}` : 'Photos'}</Text>

      {error && !photos ? (
        <Text style={styles.muted}>Could not load photos. {error}</Text>
      ) : !photos ? (
        <ActivityIndicator accessibilityLabel="Loading photos" />
      ) : !photos.length ? (
        <Text style={styles.muted}>No photos yet. Add one while you&apos;re here.</Text>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
          {photos.map((photo) => (
            <View key={photo.id} style={styles.photo}>
              <Image
                source={{ uri: photo.url }}
                style={styles.image}
                accessibilityLabel={photo.caption || `Photo by @${photo.uploader.username}`}
              />
              {photo.caption ? <Text style={styles.caption} numberOfLines={2}>{photo.caption}</Text> : null}
              <Text style={styles.meta}>
                @{photo.uploader.username} · {formatTimeAgo(new Date(photo.created_at))}
              </Text>
              {photo.distance_meters != null ? (
                <Text style={styles.meta}>Taken {photo.distance_meters} m from the spot</Text>
              ) : null}
              {photo.is_mine ? (
                confirmingId === photo.id ? (
                  <View style={styles.confirm}>
                    <Pressable accessibilityRole="button" onPress={() => remove(photo.id)} disabled={deleting}>
                      <Text style={styles.danger}>Yes, delete</Text>
                    </Pressable>
                    <Pressable accessibilityRole="button" onPress={() => setConfirmingId(null)} disabled={deleting}>
                      <Text style={styles.link}>Keep</Text>
                    </Pressable>
                  </View>
                ) : (
                  <Pressable accessibilityRole="button" onPress={() => setConfirmingId(photo.id)} disabled={deleting}>
                    <Text style={styles.danger}>Delete</Text>
                  </Pressable>
                )
              ) : null}
            </View>
          ))}
        </ScrollView>
      )}

      {message ? <Text accessibilityLiveRegion="polite" style={styles.muted}>{message}</Text> : null}
      <Link href={`/spots/${spotId}/photo`} style={styles.link}>Add a photo ›</Link>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: 20, gap: 10, backgroundColor: 'white', borderRadius: 16 },
  heading: { fontSize: 18, fontWeight: '700', color: '#142d4e' },
  muted: { color: '#7a8797' },
  strip: { gap: 12 },
  photo: { width: 180, gap: 4 },
  image: { width: 180, height: 135, borderRadius: 10, backgroundColor: '#e5edf6' },
  caption: { color: '#142d4e' },
  meta: { color: '#7a8797', fontSize: 12 },
  confirm: { flexDirection: 'row', gap: 16 },
  danger: { color: '#c0392b', fontWeight: '600' },
  link: { color: '#2463a0', fontSize: 16, fontWeight: '600' },
});

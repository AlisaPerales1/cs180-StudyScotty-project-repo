import { Link, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { listSessions } from '../api/sessions';
import SessionCard from './SessionCard';

/**
 * In-progress and upcoming study sessions at one spot, plus a link to host
 * one there. Reloads on focus so a newly hosted session shows up.
 * @param {{ spotId: number }} props
 */
export default function SpotSessionsCard({ spotId }) {
  const [sessions, setSessions] = useState(/** @type {import('../api/sessions').StudySession[] | null} */ (null));
  const [error, setError] = useState(false);

  useFocusEffect(useCallback(() => {
    let active = true;
    listSessions({ spotId })
      .then((data) => { if (active) { setSessions(data); setError(false); } })
      .catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [spotId]));

  return (
    <View style={styles.card}>
      <Text style={styles.heading}>Study sessions here</Text>
      {error ? (
        <Text style={styles.muted}>{"Couldn't load sessions for this spot."}</Text>
      ) : !sessions ? (
        <ActivityIndicator accessibilityLabel="Loading sessions" />
      ) : sessions.length ? (
        sessions.map((session) => <SessionCard key={session.id} session={session} showSpot={false} />)
      ) : (
        <Text style={styles.muted}>No sessions planned here yet.</Text>
      )}
      <Link href={{ pathname: '/sessions/new', params: { spot: spotId } }} style={styles.link}>Host a session here ›</Link>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: 20, gap: 12, backgroundColor: '#eef3f9', borderRadius: 16 },
  heading: { fontSize: 18, fontWeight: '700', color: '#142d4e' },
  muted: { color: '#7a8797' },
  link: { color: '#2463a0', fontSize: 16, fontWeight: '600' },
});

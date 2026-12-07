import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { sessionListPath } from '../api/sessions';
import ActionButton from '../components/ActionButton';
import Screen from '../components/Screen';
import SessionCard from '../components/SessionCard';
import usePagedResource from '../hooks/usePagedResource';

/** @param {{ label: string, selected: boolean, onPress: () => void }} props */
function FilterChip({ label, selected, onPress }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.chip, selected && styles.chipSelected]}
    >
      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{label}</Text>
    </Pressable>
  );
}

export default function SessionsScreen() {
  const router = useRouter();
  const [mine, setMine] = useState(false);
  const sessions = usePagedResource(sessionListPath({ mine }),
    /** @type {import('../api/sessions').StudySession[]} */ ([]));
  const now = new Date();
  const happeningNow = sessions.items.filter((session) => session.status === 'in_progress');
  const upcoming = sessions.items.filter((session) => session.status === 'upcoming');

  return (
    <Screen title="Study Circles" subtitle="A little company for your next study session.">
      <ActionButton title="Host a session" onPress={() => router.push('/sessions/new')} />

      <View style={styles.filters}>
        <FilterChip label="All sessions" selected={!mine} onPress={() => setMine(false)} />
        <FilterChip label="My sessions" selected={mine} onPress={() => setMine(true)} />
      </View>

      {sessions.error ? (
        <View style={styles.card}>
          <Text accessibilityRole="alert">Could not load sessions. {sessions.error}</Text>
          <ActionButton title="Try again" variant="secondary" onPress={sessions.refresh} />
        </View>
      ) : null}

      {!sessions.error && !sessions.loading && !sessions.items.length ? (
        <Text style={styles.muted}>
          {mine ? "You aren't hosting or going to any sessions yet." : 'No sessions right now. Host one to get started.'}
        </Text>
      ) : null}

      {happeningNow.length ? (
        <View style={styles.section}>
          <Text style={styles.heading}>Happening now</Text>
          {happeningNow.map((session) => <SessionCard key={session.id} session={session} showStatus={false} now={now} />)}
        </View>
      ) : null}

      {upcoming.length ? (
        <View style={styles.section}>
          <Text style={styles.heading}>Upcoming</Text>
          {upcoming.map((session) => <SessionCard key={session.id} session={session} showStatus={false} now={now} />)}
        </View>
      ) : null}

      {sessions.loading ? <ActivityIndicator accessibilityLabel="Loading sessions" /> : null}
      {sessions.hasMore ? <ActionButton title="More sessions" variant="secondary" onPress={sessions.loadMore} disabled={sessions.loading} /> : null}
      {!sessions.loading ? <ActionButton title="Refresh" variant="secondary" onPress={sessions.refresh} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { padding: 20, gap: 12, backgroundColor: 'white', borderRadius: 16 },
  section: { gap: 10 },
  heading: { fontSize: 18, fontWeight: '700', color: '#142d4e' },
  muted: { color: '#7a8797' },
  filters: { flexDirection: 'row', gap: 8 },
  chip: { borderWidth: 1, borderColor: '#2463a0', borderRadius: 999, paddingVertical: 6, paddingHorizontal: 14 },
  chipSelected: { backgroundColor: '#2463a0' },
  chipText: { color: '#2463a0', fontWeight: '600' },
  chipTextSelected: { color: 'white' },
});

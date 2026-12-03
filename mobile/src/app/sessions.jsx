import { Link } from 'expo-router';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import usePagedResource from '../hooks/usePagedResource';
import ActionButton from '../components/ActionButton';
import Screen from '../components/Screen';

export default function SessionsScreen() {
  const sessions = usePagedResource('moderation/report-targets/sessions/',
    /** @type {import('../api/reports').ReportSession[]} */ ([]));
  return (
    <Screen title="Study Circles" subtitle="A little company for your next study session.">
      <Text>Session creation, RSVPs, and check-ins are coming next.</Text>
      <ActionButton title="Refresh sessions" variant="secondary" onPress={sessions.refresh} disabled={sessions.loading} />
      {sessions.loading ? <ActivityIndicator /> : null}
      {sessions.error ? <Text accessibilityRole="alert">{sessions.error}</Text> : null}
      {!sessions.loading && !sessions.error && !sessions.items.length ? <Text>No study sessions yet.</Text> : null}
      {sessions.items.map((session) => (
        <View key={session.id} style={styles.card}>
          <Text style={styles.heading}>{session.title}</Text>
          <Text>Hosted by @{session.host_username} · {session.status}</Text>
          <Text>{new Date(session.starts_at).toLocaleString()}</Text>
          {session.status === 'cancelled' ? <Text>This session has been cancelled.</Text> : (
            <Link href={{ pathname: '/report', params: { session_id: session.id } }} style={styles.link}>Report session</Link>
          )}
        </View>
      ))}
      {sessions.hasMore ? <ActionButton title="More sessions" onPress={sessions.loadMore} disabled={sessions.loading} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { padding: 20, gap: 12, backgroundColor: 'white', borderRadius: 16 },
  heading: { fontSize: 17, fontWeight: '700', color: '#142d4e' },
  link: { color: '#2463a0', fontSize: 16 },
});

import { Link } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { formatAttendance, formatSessionTime, isSessionFull, sessionStatusLabel } from '../lib/sessions';

const STATUS_COLORS = { in_progress: '#1e7d4f', upcoming: '#2463a0', cancelled: '#c0392b' };

/**
 * One study session in a list, linking to its page.
 * @param {{
 *   session: import('../api/sessions').StudySession,
 *   showSpot?: boolean,
 *   showStatus?: boolean,
 *   now?: Date,
 * }} props showStatus is off where a section heading already says it
 */
export default function SessionCard({ session, showSpot = true, showStatus = true, now = new Date() }) {
  const mine = session.is_host ? "You're hosting" : session.my_rsvp === 'going' ? "You're going" : null;
  return (
    <View style={styles.card}>
      {showStatus ? (
        <Text style={[styles.status, { color: STATUS_COLORS[session.status] ?? '#7a8797' }]}>
          {sessionStatusLabel(session.status)}
        </Text>
      ) : null}
      <Link href={`/sessions/${session.id}`} style={styles.title}>
        {showSpot ? session.title : session.course.code} ›
      </Link>
      <Text style={styles.detail}>{formatSessionTime(session.starts_at, session.ends_at, now)}</Text>
      <Text style={styles.muted}>
        Hosted by @{session.host.username} · {formatAttendance(session)}
        {isSessionFull(session) ? ' · Full' : ''}
      </Text>
      {mine ? <Text style={styles.mine}>{mine}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: 16, gap: 4, backgroundColor: 'white', borderRadius: 16 },
  status: { fontSize: 13, fontWeight: '700', textTransform: 'uppercase' },
  title: { color: '#142d4e', fontSize: 17, fontWeight: '700' },
  detail: { color: '#142d4e' },
  muted: { color: '#7a8797' },
  mine: { color: '#2463a0', fontWeight: '600' },
});

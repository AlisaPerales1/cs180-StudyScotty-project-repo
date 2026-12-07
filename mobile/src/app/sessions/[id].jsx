import { Link, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { cancelSession, getSession, joinSession, leaveSession } from '../../api/sessions';
import ActionButton from '../../components/ActionButton';
import Screen from '../../components/Screen';
import {
  formatAttendance,
  formatSessionTime,
  isSessionActive,
  isSessionFull,
  sessionStatusLabel,
} from '../../lib/sessions';

export default function SessionDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams();
  const sessionId = Number(Array.isArray(id) ? id[0] : id);

  const [session, setSession] = useState(/** @type {import('../../api/sessions').StudySessionDetail | null} */ (null));
  const [loadError, setLoadError] = useState('');
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [confirmingCancel, setConfirmingCancel] = useState(false);

  // Reload on focus so joins by other people and moderator cancellations show up.
  useFocusEffect(useCallback(() => {
    let active = true;
    setLoadError('');
    setMessage('');
    setConfirmingCancel(false);
    // Tab screens stay mounted; don't show the previous session while another loads.
    setSession((current) => (current?.id === sessionId ? current : null));
    getSession(sessionId)
      .then((data) => { if (active) setSession(data); })
      .catch((error) => { if (active) setLoadError(error.message || 'Could not load this session.'); });
    return () => { active = false; };
    // "Try again" bumps loadAttempt to restart the same request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId, loadAttempt]));

  /** @param {(id: number) => Promise<import('../../api/sessions').StudySessionDetail>} action @param {string} done */
  const run = async (action, done) => {
    setBusy(true);
    setMessage('');
    try {
      setSession(await action(sessionId));
      setMessage(done);
    } catch (error) {
      setMessage(error.message || 'Something went wrong. Please try again.');
      // The session may have changed (e.g. filled up); show its current state.
      getSession(sessionId).then(setSession).catch(() => {});
    } finally {
      setBusy(false);
      setConfirmingCancel(false);
    }
  };

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/sessions'));

  return (
    <Screen title={session ? session.title : 'Study session'}>
      <Pressable accessibilityRole="link" onPress={goBack}>
        <Text style={styles.link}>‹ Back</Text>
      </Pressable>

      {loadError && !session ? (
        <View style={styles.card}>
          <Text>{loadError}</Text>
          <ActionButton title="Try again" onPress={() => setLoadAttempt((value) => value + 1)} />
        </View>
      ) : !session ? (
        <ActivityIndicator accessibilityLabel="Loading session" />
      ) : (
        <>
          <View style={styles.card}>
            <Text style={styles.status}>{sessionStatusLabel(session.status)}</Text>
            <Text style={styles.detail}>{formatSessionTime(session.starts_at, session.ends_at)}</Text>
            <Link href={`/spots/${session.spot.id}`} style={styles.link}>{session.spot.name} ›</Link>
            <Text style={styles.muted}>Course: {session.course.code}</Text>
            <Text style={styles.muted}>Hosted by @{session.host.username}</Text>
            {session.status === 'cancelled' ? (
              <Text style={styles.warning}>
                {session.cancellation_reason === 'admin_report'
                  ? 'This session was cancelled by a moderator.'
                  : 'The host cancelled this session.'}
              </Text>
            ) : null}
          </View>

          <View style={styles.card}>
            <Text style={styles.heading}>{`Who's going · ${formatAttendance(session)}`}</Text>
            {session.attendees.map((attendee) => (
              <Text key={attendee.username}>
                @{attendee.username}{attendee.username === session.host.username ? ' (host)' : ''}
              </Text>
            ))}
          </View>

          {isSessionActive(session.status) ? (
            <View style={styles.actions}>
              {session.is_host ? (
                confirmingCancel ? (
                  <>
                    <Text>Cancel this session for everyone?</Text>
                    <ActionButton title="Yes, cancel session" onPress={() => run(cancelSession, 'Session cancelled.')} disabled={busy} />
                    <ActionButton title="Keep session" variant="secondary" onPress={() => setConfirmingCancel(false)} disabled={busy} />
                  </>
                ) : (
                  <ActionButton title="Cancel session" variant="secondary" onPress={() => setConfirmingCancel(true)} disabled={busy} />
                )
              ) : session.my_rsvp === 'going' ? (
                <ActionButton title="Leave session" variant="secondary" onPress={() => run(leaveSession, 'You left this session.')} disabled={busy} />
              ) : isSessionFull(session) ? (
                <Text style={styles.muted}>This session is full.</Text>
              ) : (
                <ActionButton title="Join session" onPress={() => run(joinSession, "You're going! See you there.")} disabled={busy} />
              )}
            </View>
          ) : null}

          {message ? <Text accessibilityLiveRegion="polite" style={styles.message}>{message}</Text> : null}

          {!session.is_host && session.status !== 'cancelled' ? (
            <Link href={{ pathname: '/report', params: { session_id: session.id } }} style={styles.reportLink}>
              Report session
            </Link>
          ) : null}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { padding: 20, gap: 8, backgroundColor: 'white', borderRadius: 16 },
  actions: { gap: 10 },
  status: { fontSize: 13, fontWeight: '700', color: '#2463a0', textTransform: 'uppercase' },
  heading: { fontSize: 18, fontWeight: '700', color: '#142d4e' },
  detail: { fontSize: 16, color: '#142d4e' },
  link: { color: '#2463a0', fontSize: 16, fontWeight: '600' },
  reportLink: { color: '#7a8797', fontSize: 15 },
  muted: { color: '#7a8797' },
  warning: { color: '#c0392b', fontWeight: '600' },
  message: { color: '#2463a0' },
});

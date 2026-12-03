import { Link, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { getReportSession, submitReport } from '../api/reports';
import { getModerationAccess } from '../api/moderation';
import usePagedResource from '../hooks/usePagedResource';
import ActionButton from '../components/ActionButton';
import Screen from '../components/Screen';

export default function ReportScreen() {
  const { session_id } = useLocalSearchParams();
  const sessionId = session_id === undefined ? null : Number(session_id);
  return <ReportForm key={String(sessionId)} sessionId={sessionId} />;
}

/** @param {{ sessionId: number | null }} props */
function ReportForm({ sessionId }) {
  const isSession = sessionId !== null;
  const [session, setSession] = useState(/** @type {import('../api/reports').ReportSession | null} */ (null));
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const users = usePagedResource(`moderation/report-targets/users/?search=${encodeURIComponent(query)}`,
    /** @type {import('../api/reports').ReportUser[]} */ ([]));
  const [reporter, setReporter] = useState('');
  const [target, setTarget] = useState(/** @type {import('../api/reports').ReportUser | null} */ (null));
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    getModerationAccess().then((access) => { if (active) setReporter(access.username); })
      .catch((error) => { if (active) setMessage(error.message); });
    if (isSession) getReportSession(sessionId).then((value) => { if (active) setSession(value); })
      .catch((error) => { if (active) setMessage(error.message); });
    return () => { active = false; };
  }, [sessionId, isSession, loadAttempt]);

  async function submit() {
    if (saving || (!isSession && !target)) return;
    setSaving(true);
    setMessage('');
    try {
      const report = await submitReport({ target_id: isSession ? sessionId : target.id,
        target_type: isSession ? 'session' : 'user', reason, details });
      setMessage(`Report #${report.id} submitted for review.`);
      setReason('');
      setDetails('');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not submit the report.');
    } finally { setSaving(false); }
  }

  return (
    <Screen title={isSession ? 'Report a session' : 'Report a user'} subtitle="Help keep study spaces welcoming.">
      <Link href={isSession ? '/sessions' : '/profile'} style={styles.link}>Back to {isSession ? 'Study Circles' : 'profile'}</Link>
      {reporter ? <Text>Reporting as @{reporter}</Text> : null}
      <Text style={styles.muted}>Reports are private to staff. Submitting a report does not automatically restrict an account or cancel a session.</Text>
      <View style={styles.card}>
        {isSession ? <>
          <Text style={styles.heading}>Session: {session?.title || 'Unavailable'}</Text>
          {!session ? <ActionButton title="Retry loading session" onPress={() => setLoadAttempt((value) => value + 1)} /> : null}
        </> : <>
          <Text style={styles.heading}>Who are you reporting?</Text>
          <TextInput accessibilityLabel="Search users to report" placeholder="Search username" value={search} onChangeText={setSearch} autoCapitalize="none" style={styles.input} />
          <ActionButton title="Search users" variant="secondary" onPress={() => { setQuery(search.trim()); users.refresh(); }} />
          {users.loading ? <ActivityIndicator /> : null}
          {users.error ? <Text accessibilityRole="alert">{users.error}</Text> : null}
          {!users.loading && !users.error && !users.items.length ? <Text>No users found.</Text> : null}
          {users.items.map((user) => <Pressable key={user.id} accessibilityRole="radio" accessibilityState={{ checked: target?.id === user.id }}
            onPress={() => setTarget(user)} style={[styles.option, target?.id === user.id && styles.selected]}><Text>@{user.username}</Text></Pressable>)}
          {users.hasMore ? <ActionButton title="More users" onPress={users.loadMore} disabled={users.loading} /> : null}
          {target ? <Text>Selected: @{target.username}</Text> : null}
        </>}
        <Text style={styles.heading}>Reason (required)</Text>
        <TextInput accessibilityLabel="Report reason" value={reason} onChangeText={setReason} maxLength={100} style={styles.input} editable={!saving} />
        <Text style={styles.heading}>Additional context (optional)</Text>
        <TextInput accessibilityLabel="Report details" value={details} onChangeText={setDetails} multiline maxLength={2000} style={[styles.input, styles.details]} editable={!saving} />
        <ActionButton title={saving ? 'Submitting…' : 'Submit report'} onPress={submit}
          disabled={saving || !reason.trim() || (isSession ? !session || session.status === 'cancelled' : !target)} />
        {session?.status === 'cancelled' ? <Text>This session has been cancelled.</Text> : null}
      </View>
      {message ? <Text accessibilityLiveRegion="polite">{message}</Text> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { padding: 20, gap: 14, backgroundColor: 'white', borderRadius: 16 },
  heading: { fontSize: 16, fontWeight: '600', color: '#142d4e' },
  muted: { color: '#526277', lineHeight: 22 },
  link: { color: '#2463a0', fontSize: 16 },
  option: { padding: 14, borderWidth: 1, borderColor: '#cfd8e3', borderRadius: 10 },
  selected: { borderColor: '#2463a0', backgroundColor: '#eaf1f9' },
  input: { borderWidth: 1, borderColor: '#cfd8e3', borderRadius: 10, padding: 12, color: '#142d4e', fontSize: 16 },
  details: { minHeight: 100, textAlignVertical: 'top' },
});

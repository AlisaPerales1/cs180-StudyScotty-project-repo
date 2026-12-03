import { Link, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { REPORT_STATUSES, reviewReport } from '../api/reports';
import usePagedResource from '../hooks/usePagedResource';
import AdminGate from '../components/AdminGate';
import ActionButton from '../components/ActionButton';
import Screen from '../components/Screen';

export default function AdminReportsScreen() {
  return <AdminGate><ReportMonitoring /></AdminGate>;
}

function ReportMonitoring() {
  const [filter, setFilter] = useState('all');
  const [type, setType] = useState('all');
  const [note, setNote] = useState('');
  const [hours, setHours] = useState(24);
  const [pendingAction, setPendingAction] = useState(/** @type {import('../api/reports').ReviewAction | null} */ (null));
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [selected, setSelected] = useState(/** @type {import('../api/reports').Report | null} */ (null));
  const reports = usePagedResource(`moderation/reports/?${filter === 'all' ? '' : `status=${filter}&`}${type === 'all' ? '' : `target_type=${type}`}`,
    /** @type {import('../api/reports').Report[]} */ ([]));
  const users = usePagedResource('moderation/users/',
    /** @type {import('../api/moderation').ModerationAccount[]} */ ([]));

  useFocusEffect(useCallback(() => {
    setSelected(null);
    setPendingAction(null);
    setNote('');
    setMessage('');
  }, []));

  /** @param {import('../api/reports').ReviewAction} action */
  async function review(action) {
    if (!selected || saving) return;
    if (!note.trim()) { setMessage('Enter a review reason.'); return; }
    setSaving(true);
    setMessage('');
    try {
      const result = await reviewReport(selected.id, action, note.trim(),
        action === 'suspend' ? new Date(Date.now() + hours * 3600000).toISOString() : undefined);
      setSelected(result);
      setMessage('Review saved.');
      setPendingAction(null);
      setNote('');
      reports.refresh();
      users.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not review this report.');
    } finally { setSaving(false); }
  }

  /** @param {import('../api/reports').ReviewAction} action */
  function prepare(action) {
    if (!note.trim()) { setMessage('Enter a review reason.'); return; }
    setMessage('');
    setPendingAction(action);
  }

  return (
    <Screen title="Report monitoring" subtitle="Review user-submitted reports.">
      <Link href="/admin" style={styles.link}>Back to account moderation</Link>
      <Text style={styles.muted}>Staff only. Counts are reports, not confirmed violations. Reviewed does not mean confirmed.</Text>
      {selected ? (
        <View style={styles.card}>
          <Text style={styles.heading}>Report #{selected.id}</Text>
          <Text>Status: {selected.status}</Text>
          <Text>Reported {selected.target_type}: {selected.target_name}</Text>
          {selected.session_status ? <Text>Session status: {selected.session_status}</Text> : null}
          <Text>Submitted by: @{selected.reporter_username}</Text>
          <Text style={styles.muted}>{new Date(selected.created_at).toLocaleString()}</Text>
          <Text style={styles.heading}>Reason</Text><Text>{selected.reason}</Text>
          <Text style={styles.heading}>Context</Text><Text>{selected.details || 'No additional context provided.'}</Text>
          {selected.reviewed_at ? <>
            <Text>Reviewed by @{selected.reviewed_by} · {new Date(selected.reviewed_at).toLocaleString()}</Text>
            <Text>Decision: {selected.review_action || selected.status}</Text>
            <Text>Review reason: {selected.review_note || 'No legacy review note.'}</Text>
            {selected.account_action_id ? <Text>Linked account action #{selected.account_action_id}</Text> : null}
          </> : null}
          {selected.status === 'pending' ? <>
            <Text style={styles.heading}>Review reason (required)</Text>
            <TextInput accessibilityLabel="Report review reason" value={note} onChangeText={setNote}
              placeholder="Explain your decision" multiline maxLength={2000} style={styles.input} editable={!saving && !pendingAction} />
            {pendingAction ? <>
              <Text>Confirm {pendingAction === 'suspend' ? `suspension for ${hours} hours` : pendingAction.replace('_', ' ')} for {selected.target_name}?</Text>
              <Text>{note}</Text>
              <ActionButton title="Confirm action" onPress={() => review(pendingAction)} disabled={saving} />
              <ActionButton title="Keep report pending" variant="secondary" onPress={() => setPendingAction(null)} disabled={saving} />
            </> : <>
              <ActionButton title="Dismiss report" variant="secondary" onPress={() => review('dismiss')} disabled={saving} />
              <ActionButton title="Resolve without restriction" variant="secondary" onPress={() => review('resolve')} disabled={saving} />
              {selected.target_type === 'user' ? <>
                <Text>Suspension duration</Text>
                <View style={styles.filters}>{[1, 24, 168].map((duration) => <Pressable key={duration} accessibilityRole="radio"
                  accessibilityState={{ checked: hours === duration }} onPress={() => setHours(duration)} style={[styles.filter, hours === duration && styles.selected]}>
                  <Text>{duration === 168 ? '7 days' : `${duration} hours`}</Text></Pressable>)}</View>
                <ActionButton title="Suspend reported user" onPress={() => prepare('suspend')} disabled={saving} />
                <ActionButton title="Ban reported user" onPress={() => prepare('ban')} disabled={saving} />
              </> : <ActionButton title="Cancel reported session" onPress={() => prepare('cancel_session')}
                disabled={saving || !['upcoming', 'in_progress'].includes(selected.session_status)} />}
            </>}
          </> : null}
          {message ? <Text accessibilityLiveRegion="polite">{message}</Text> : null}
          <ActionButton title="Back to report list" variant="secondary" disabled={saving} onPress={() => {
            setSelected(null); setPendingAction(null); setMessage(''); setNote(''); reports.refresh();
          }} />
        </View>
      ) : <>
        <View style={styles.card}>
          <Text style={styles.heading}>User report counts · All statuses</Text>
          <Text style={styles.muted}>Submitted includes both target types. Received counts direct user reports only.</Text>
          {users.error ? <Text accessibilityRole="alert">{users.error}</Text> : null}
          {users.items.map((user) => <View key={user.user_id}>
            <Text style={styles.heading}>@{user.username}</Text>
            <Text>Submitted: {user.submitted_count} · Received: {user.received_count}</Text>
          </View>)}
          {users.hasMore ? <ActionButton title="More account counts" onPress={users.loadMore} disabled={users.loading} /> : null}
        </View>
        <Text style={styles.heading}>Reports ({reports.count})</Text>
        <View style={styles.filters}>{['all', 'user', 'session'].map((value) => <Pressable key={value} accessibilityRole="radio"
          accessibilityLabel={`Report type: ${value}`} accessibilityState={{ checked: type === value }} onPress={() => setType(value)}
          style={[styles.filter, type === value && styles.selected]}><Text>{value === 'all' ? 'All targets' : value}</Text></Pressable>)}</View>
        <View style={styles.filters}>{['all', ...REPORT_STATUSES].map((status) => <Pressable key={status} accessibilityRole="radio"
          accessibilityState={{ checked: filter === status }} onPress={() => setFilter(status)} style={[styles.filter, filter === status && styles.selected]}>
          <Text>{status}</Text></Pressable>)}</View>
        <ActionButton title="Refresh reports" variant="secondary" onPress={() => { reports.refresh(); users.refresh(); }} disabled={reports.loading} />
        {reports.loading ? <ActivityIndicator /> : null}
        {reports.error ? <Text accessibilityRole="alert">{reports.error}</Text> : null}
        {!reports.loading && !reports.error && !reports.items.length ? <Text>No reports match these filters.</Text> : null}
        {reports.items.map((report) => <Pressable key={report.id} accessibilityRole="button"
          accessibilityLabel={`View report ${report.id} about ${report.target_name}`} onPress={() => { setSelected(report); setMessage(''); }} style={styles.card}>
          <Text style={styles.heading}>#{report.id} · {report.target_type} · {report.target_name}</Text>
          <Text>{report.status} · {report.reason}</Text>
          <Text style={styles.muted}>From @{report.reporter_username} · {new Date(report.created_at).toLocaleString()}</Text>
          <Text style={styles.link}>View details</Text>
        </Pressable>)}
        {reports.hasMore ? <ActionButton title="More reports" onPress={reports.loadMore} disabled={reports.loading} /> : null}
      </>}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { padding: 20, gap: 12, backgroundColor: 'white', borderRadius: 16 },
  heading: { fontSize: 17, fontWeight: '700', color: '#142d4e' },
  muted: { color: '#526277', lineHeight: 22 },
  link: { color: '#2463a0', fontSize: 16 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  filter: { padding: 12, borderWidth: 1, borderColor: '#cfd8e3', borderRadius: 10 },
  selected: { borderColor: '#2463a0', backgroundColor: '#eaf1f9' },
  input: { borderWidth: 1, borderColor: '#cfd8e3', borderRadius: 10, padding: 12, minHeight: 80, textAlignVertical: 'top', color: '#142d4e', fontSize: 16 },
});

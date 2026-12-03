import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { ActivityIndicator, Text } from 'react-native';
import { getModerationAccess } from '../api/moderation';
import ActionButton from './ActionButton';
import Screen from './Screen';

/** @param {{ children: import('react').ReactNode }} props */
export default function AdminGate({ children }) {
  const [allowed, setAllowed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useFocusEffect(useCallback(() => {
    let active = true;
    setAllowed(false);
    setLoading(true);
    setError('');
    getModerationAccess().then((access) => {
      if (!active) return;
      setAllowed(access.is_staff);
      if (!access.is_staff) setError('Only staff can access moderation.');
    }).catch((err) => { if (active) setError(err.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
    // The explicit retry reruns this access check without changing its input.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]));
  if (loading || !allowed) return (
    <Screen title="Administration">
      {loading ? <ActivityIndicator accessibilityLabel="Checking staff access" /> : <>
        <Text accessibilityRole="alert">{error}</Text>
        <ActionButton title="Retry access check" onPress={() => setAttempt((value) => value + 1)} />
      </>}
    </Screen>
  );
  return children;
}

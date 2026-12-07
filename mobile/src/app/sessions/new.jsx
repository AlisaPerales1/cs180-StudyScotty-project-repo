import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { createSession } from '../../api/sessions';
import { MOCK_SPOTS } from '../../api/spots';
import ActionButton from '../../components/ActionButton';
import Screen from '../../components/Screen';
import {
  DEFAULT_CAPACITY,
  LENGTH_OPTIONS,
  MAX_CAPACITY,
  MIN_CAPACITY,
  START_OPTIONS,
  sessionTimes,
} from '../../lib/sessions';

/** @param {{ label: string, selected: boolean, onPress: () => void, disabled?: boolean }} props */
function Choice({ label, selected, onPress, disabled }) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected, disabled: !!disabled }}
      onPress={onPress}
      disabled={disabled}
      style={[styles.choice, selected && styles.choiceSelected]}
    >
      <Text style={[styles.choiceText, selected && styles.choiceTextSelected]}>{label}</Text>
    </Pressable>
  );
}

export default function NewSessionScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const presetSpot = Number(Array.isArray(params.spot) ? params.spot[0] : params.spot);

  // Spot names come from the mobile fixtures, whose IDs match the backend demo spots.
  const [spotId, setSpotId] = useState(/** @type {number | null} */ (null));
  const [courseCode, setCourseCode] = useState('');
  const [startIn, setStartIn] = useState(START_OPTIONS[0].minutes);
  const [length, setLength] = useState(LENGTH_OPTIONS[1].minutes);
  const [capacity, setCapacity] = useState(DEFAULT_CAPACITY);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Tab screens stay mounted, so start a fresh form each time this one opens.
  useFocusEffect(useCallback(() => {
    setSpotId(MOCK_SPOTS.some((spot) => spot.id === presetSpot) ? presetSpot : null);
    setCourseCode('');
    setStartIn(START_OPTIONS[0].minutes);
    setLength(LENGTH_OPTIONS[1].minutes);
    setCapacity(DEFAULT_CAPACITY);
    setError('');
  }, [presetSpot]));

  const submit = async () => {
    if (spotId == null) { setError('Choose a spot.'); return; }
    setSaving(true);
    setError('');
    try {
      const session = await createSession({
        spot: spotId,
        course_code: courseCode,
        capacity,
        ...sessionTimes(startIn, length),
      });
      router.replace(`/sessions/${session.id}`);
    } catch (err) {
      setError(err.message || 'Could not create the session. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen title="Host a session" subtitle="Pick a spot and a time; others can join until it's full.">
      <Pressable accessibilityRole="link" onPress={() => (router.canGoBack() ? router.back() : router.replace('/sessions'))}>
        <Text style={styles.link}>‹ Back</Text>
      </Pressable>

      <View style={styles.card}>
        <Text style={styles.label}>Spot</Text>
        <View accessibilityRole="radiogroup" style={styles.choices}>
          {MOCK_SPOTS.map((spot) => (
            <Choice key={spot.id} label={spot.name} selected={spotId === spot.id} onPress={() => setSpotId(spot.id)} disabled={saving} />
          ))}
        </View>

        <Text style={styles.label}>Course</Text>
        <TextInput
          accessibilityLabel="Course code"
          placeholder="e.g. CS 180"
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={30}
          value={courseCode}
          onChangeText={setCourseCode}
          editable={!saving}
          style={styles.input}
        />

        <Text style={styles.label}>Starts</Text>
        <View accessibilityRole="radiogroup" style={styles.choices}>
          {START_OPTIONS.map((option) => (
            <Choice key={option.minutes} label={option.label} selected={startIn === option.minutes} onPress={() => setStartIn(option.minutes)} disabled={saving} />
          ))}
        </View>

        <Text style={styles.label}>Length</Text>
        <View accessibilityRole="radiogroup" style={styles.choices}>
          {LENGTH_OPTIONS.map((option) => (
            <Choice key={option.minutes} label={option.label} selected={length === option.minutes} onPress={() => setLength(option.minutes)} disabled={saving} />
          ))}
        </View>

        <Text style={styles.label}>Group size (including you)</Text>
        <View style={styles.stepper}>
          <ActionButton
            title="−"
            variant="secondary"
            onPress={() => setCapacity((value) => Math.max(MIN_CAPACITY, value - 1))}
            disabled={saving || capacity <= MIN_CAPACITY}
          />
          <Text accessibilityLabel={`Group size ${capacity}`} style={styles.capacity}>{capacity}</Text>
          <ActionButton
            title="+"
            variant="secondary"
            onPress={() => setCapacity((value) => Math.min(MAX_CAPACITY, value + 1))}
            disabled={saving || capacity >= MAX_CAPACITY}
          />
        </View>
      </View>

      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      <ActionButton title={saving ? 'Creating…' : 'Create session'} onPress={submit} disabled={saving} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { padding: 20, gap: 10, backgroundColor: 'white', borderRadius: 16 },
  link: { color: '#2463a0', fontSize: 16, fontWeight: '600' },
  label: { fontSize: 13, fontWeight: '600', color: '#526277', marginTop: 6 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: { borderWidth: 1, borderColor: '#2463a0', borderRadius: 999, paddingVertical: 6, paddingHorizontal: 12 },
  choiceSelected: { backgroundColor: '#2463a0' },
  choiceText: { color: '#2463a0' },
  choiceTextSelected: { color: 'white', fontWeight: '600' },
  input: { borderWidth: 1, borderColor: '#c9d3df', borderRadius: 10, padding: 12, fontSize: 16 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  capacity: { fontSize: 20, fontWeight: '700', color: '#142d4e', minWidth: 32, textAlign: 'center' },
  error: { color: '#c0392b' },
});

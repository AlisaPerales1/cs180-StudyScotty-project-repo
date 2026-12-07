import { Link, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { listSpots } from '../api/spots';
import ActionButton from '../components/ActionButton';
import CampusMap from '../components/CampusMap';
import Screen from '../components/Screen';
import { BUSYNESS_LEGEND, SPOT_FILTERS, filtersFor, spotBusyness, spotFeatureSummary } from '../lib/spots';

/** @param {{ color: string, label: string }} props */
function BusynessDot({ color, label }) {
  return (
    <View style={styles.badge}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text style={styles.badgeText}>{label}</Text>
    </View>
  );
}

/** @param {{ label: string, selected: boolean, onPress: () => void }} props */
function FilterChip({ label, selected, onPress }) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={[styles.chip, selected && styles.chipSelected]}
    >
      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{label}</Text>
    </Pressable>
  );
}

export default function DiscoverScreen() {
  const router = useRouter();
  const [filterKeys, setFilterKeys] = useState(/** @type {string[]} */ ([]));
  const [loadAttempt, setLoadAttempt] = useState(0);
  // The latest response and the request it answers; a newer request means loading.
  const [result, setResult] = useState(/** @type {{
    request: string, spots: import('../api/spots').SpotPin[], error: string,
  } | null} */ (null));
  const request = `${filterKeys.join(',')}#${loadAttempt}`;
  const loading = result?.request !== request;
  const spots = result?.spots ?? [];
  const error = loading ? '' : result.error;

  // Runs again whenever the tab is focused, so pin colors pick up new check-ins.
  useFocusEffect(useCallback(() => {
    let active = true;
    listSpots(filtersFor(filterKeys))
      .then((data) => { if (active) setResult({ request, spots: data, error: '' }); })
      .catch((err) => {
        if (active) setResult({ request, spots: [], error: err.message || 'Could not load study spots.' });
      });
    return () => { active = false; };
    // request already encodes filterKeys and loadAttempt.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request]));

  /** @param {string} key */
  const toggleFilter = (key) => setFilterKeys((keys) => (
    keys.includes(key) ? keys.filter((item) => item !== key) : [...keys, key]
  ));

  return (
    <Screen title="Find your study spot" subtitle="Explore campus and make room for your next good idea.">
      <View style={styles.filters}>
        {SPOT_FILTERS.map((option) => (
          <FilterChip
            key={option.key}
            label={option.label}
            selected={filterKeys.includes(option.key)}
            onPress={() => toggleFilter(option.key)}
          />
        ))}
      </View>

      <CampusMap spots={error ? [] : spots} onSelectSpot={(spot) => router.push(`/spots/${spot.id}`)} />
      <View accessibilityLabel="Pin colors show how busy each spot is" style={styles.legend}>
        {BUSYNESS_LEGEND.map((item) => <BusynessDot key={item.label} {...item} />)}
      </View>

      {error ? (
        <View style={styles.card}>
          <Text accessibilityRole="alert">Could not load study spots. {error}</Text>
          <ActionButton title="Try again" variant="secondary" onPress={() => setLoadAttempt((value) => value + 1)} />
        </View>
      ) : loading ? (
        <ActivityIndicator accessibilityLabel="Loading study spots" />
      ) : !spots.length ? (
        <Text style={styles.muted}>
          {filterKeys.length ? 'No spots match these filters.' : 'No study spots yet.'}
        </Text>
      ) : (
        <View style={styles.list}>
          {spots.map((spot) => (
            <View key={spot.id} style={styles.row}>
              <Link href={`/spots/${spot.id}`} style={styles.name}>{spot.name} ›</Link>
              <BusynessDot {...spotBusyness(spot)} />
              {spotFeatureSummary(spot) ? <Text style={styles.muted}>{spotFeatureSummary(spot)}</Text> : null}
            </View>
          ))}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1, borderColor: '#2463a0', borderRadius: 999, paddingVertical: 6, paddingHorizontal: 14 },
  chipSelected: { backgroundColor: '#2463a0' },
  chipText: { color: '#2463a0', fontWeight: '600' },
  chipTextSelected: { color: 'white' },
  card: { padding: 20, gap: 12, backgroundColor: 'white', borderRadius: 16 },
  list: { gap: 10 },
  row: { padding: 16, gap: 4, backgroundColor: 'white', borderRadius: 16 },
  name: { color: '#2463a0', fontSize: 16, fontWeight: '600' },
  muted: { color: '#7a8797' },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  badgeText: { color: '#526277', fontSize: 13 },
});

import { Link, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { getBusynessSummary } from '../../../api/busyness';
import { addFavorite, getFavorite, removeFavorite, setOpeningReminderEnabled } from '../../../api/favorites';
import { getSpot } from '../../../api/spots';
import ActionButton from '../../../components/ActionButton';
import BusynessCard from '../../../components/BusynessCard';
import FavoriteButton from '../../../components/FavoriteButton';
import OpeningHoursCard from '../../../components/OpeningHoursCard';
import Screen from '../../../components/Screen';
import SpotPhotosCard from '../../../components/SpotPhotosCard';
import SpotSessionsCard from '../../../components/SpotSessionsCard';
import { addReportToSummary, busynessLabel } from '../../../lib/busyness';
import { checkInAtSpot } from '../../../lib/checkin';
import { CHECK_IN_RADIUS_METERS } from '../../../lib/proximity';
import {
  REMINDER_LEAD_MINUTES,
  disableOpeningReminder,
  enableOpeningReminder,
  remindersSupported,
  syncOpeningReminder,
} from '../../../lib/reminders';

const FAILURE_MESSAGES = {
  unsupported: 'Reminders are only available in the iOS and Android app.',
  no_schedule: 'Reminders need a weekly schedule, so they are unavailable for this spot.',
  permission_denied: 'Notifications are turned off for StudyScotty. Enable them in Settings to get reminders.',
};
const REMINDER_NOT_ON_DEVICE = "Your account has a reminder for this spot, but it isn't set up on this phone. Turn it on to get notifications here.";

/** @param {import('../../../lib/checkin').CheckInResult} result */
function checkInFailureMessage(result) {
  if (!('reason' in result)) return '';
  switch (result.reason) {
    case 'permission_denied':
      return 'Location access is off for StudyScotty. Turn it on in Settings to check in.';
    case 'location_unavailable':
      return "Couldn't get your location. Move somewhere with a clearer signal and try again.";
    case 'too_far':
      return `You're about ${result.distanceMeters} m away. Get within ${CHECK_IN_RADIUS_METERS} m of the spot to check in.`;
    default:
      return 'Could not check in. Please try again.';
  }
}

export default function SpotDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams();
  const spotId = Number(Array.isArray(id) ? id[0] : id);

  const [spot, setSpot] = useState(/** @type {import('../../../api/spots').Spot | null} */ (null));
  const [loadError, setLoadError] = useState('');
  const [loadAttempt, setLoadAttempt] = useState(0);

  // False while the favorite is loading or if it failed to load, so the
  // favorite button and reminder switch never act on an unknown state.
  const [favoriteReady, setFavoriteReady] = useState(false);
  const [favoriteLoadError, setFavoriteLoadError] = useState(false);
  const [favorited, setFavorited] = useState(false);
  const [updatingFavorite, setUpdatingFavorite] = useState(false);
  const [favoriteMessage, setFavoriteMessage] = useState('');

  const [reminderOn, setReminderOn] = useState(false);
  const [updatingReminder, setUpdatingReminder] = useState(false);
  const [reminderMessage, setReminderMessage] = useState('');

  const [busyness, setBusyness] = useState(/** @type {import('../../../lib/busyness').BusynessSummary} */ (null));
  const [busynessLoadError, setBusynessLoadError] = useState(false);
  const [checkingIn, setCheckingIn] = useState(false);
  const [checkInMessage, setCheckInMessage] = useState('');

  // The spot itself is required; favorite and busyness come from the server
  // and load separately, so one failing only affects its own section.
  useEffect(() => {
    let active = true;
    getSpot(spotId)
      .then((spotData) => {
        if (!active) return;
        setSpot(spotData);

        getBusynessSummary(spotId)
          .then((busynessData) => {
            if (!active) return;
            setBusyness(busynessData);
            setBusynessLoadError(false);
          })
          .catch(() => { if (active) setBusynessLoadError(true); });

        getFavorite(spotId)
          .then(async (favorite) => {
            if (!active) return;
            setFavorited(!!favorite);
            setFavoriteLoadError(false);
            let sync = { on: false, missing: false };
            try {
              sync = await syncOpeningReminder(spotData, !!favorite?.opening_reminder_enabled);
            } catch {
              // Leave the switch off; turning it on schedules the reminder again.
            }
            if (!active) return;
            setReminderOn(sync.on);
            if (sync.missing) setReminderMessage(REMINDER_NOT_ON_DEVICE);
            setFavoriteReady(true);
          })
          .catch(() => { if (active) setFavoriteLoadError(true); });
      })
      .catch(() => { if (active) setLoadError('Could not load this spot.'); });
    return () => { active = false; };
  }, [spotId, loadAttempt]);

  const retryLoad = () => {
    setLoadError('');
    setFavoriteLoadError(false);
    setBusynessLoadError(false);
    setFavoriteReady(false);
    setFavoriteMessage('');
    setReminderMessage('');
    setLoadAttempt((value) => value + 1);
  };

  const toggleFavorite = async () => {
    setUpdatingFavorite(true);
    setFavoriteMessage('');
    try {
      if (favorited) {
        // The reminder setting lives on the favorite, so removing it also stops
        // reminders. Update the account first so a failure changes nothing.
        await removeFavorite(spot.id);
        setFavorited(false);
        if (reminderOn) {
          await disableOpeningReminder(spot.id);
          setReminderOn(false);
        }
        setFavoriteMessage(reminderOn ? 'Removed from favorites. Opening reminder turned off.' : 'Removed from favorites.');
      } else {
        await addFavorite(spot.id);
        setFavorited(true);
        setFavoriteMessage('Saved to your favorites.');
      }
    } catch {
      setFavoriteMessage('Could not update your favorites. Please try again.');
    } finally {
      setUpdatingFavorite(false);
    }
  };

  /** @param {boolean} next */
  const toggleReminder = async (next) => {
    setUpdatingReminder(true);
    setReminderMessage('');
    try {
      if (next) {
        const result = await enableOpeningReminder(spot);
        if ('reason' in result) {
          setReminderMessage(FAILURE_MESSAGES[result.reason]);
        } else {
          try {
            await setOpeningReminderEnabled(spot.id, true);
          } catch (error) {
            // Keep the phone in step with the account, which still says off.
            await disableOpeningReminder(spot.id);
            throw error;
          }
          setReminderOn(true);
          setFavorited(true);
          setReminderMessage(`You'll be reminded ${REMINDER_LEAD_MINUTES} minutes before it opens. Saved to your favorites.`);
        }
      } else {
        await setOpeningReminderEnabled(spot.id, false);
        await disableOpeningReminder(spot.id);
        setReminderOn(false);
        setReminderMessage('Reminder turned off.');
      }
    } catch {
      setReminderMessage('Could not update the reminder. Please try again.');
    } finally {
      setUpdatingReminder(false);
    }
  };

  /** @param {import('../../../lib/busyness').BusynessLevel} level */
  const checkIn = async (level) => {
    setCheckingIn(true);
    setCheckInMessage('');
    try {
      const result = await checkInAtSpot(spot, level);
      if ('reason' in result) {
        setCheckInMessage(checkInFailureMessage(result));
      } else {
        setBusyness((current) => addReportToSummary(current, result.report));
        setCheckInMessage(`Checked in! You reported "${busynessLabel(level)}". Thanks for helping other students.`);
      }
    } finally {
      setCheckingIn(false);
    }
  };

  const canRemind = remindersSupported && spot?.hours_status === 'scheduled';

  return (
    <Screen title={spot ? spot.name : 'Study spot'}>
      <Pressable accessibilityRole="link" onPress={() => (router.canGoBack() ? router.back() : router.replace('/discovery'))}>
        <Text style={styles.link}>‹ Back</Text>
      </Pressable>

      {loadError ? (
        <View style={styles.card}>
          <Text>{loadError}</Text>
          <ActionButton title="Try again" onPress={retryLoad} />
        </View>
      ) : !spot ? (
        <ActivityIndicator accessibilityLabel="Loading spot" />
      ) : (
        <>
          {favoriteLoadError ? (
            <View style={styles.card}>
              <Text>Could not load your favorite and reminder settings for this spot.</Text>
              <ActionButton title="Try again" onPress={retryLoad} />
            </View>
          ) : null}

          <View style={styles.favoriteRow}>
            <FavoriteButton favorited={favorited} onToggle={toggleFavorite} disabled={!favoriteReady || updatingFavorite} />
            {favoriteMessage ? <Text accessibilityLiveRegion="polite" style={styles.message}>{favoriteMessage}</Text> : null}
          </View>

          <BusynessCard
            summary={busyness}
            unavailable={busynessLoadError}
            onCheckIn={checkIn}
            checkingIn={checkingIn}
            message={checkInMessage}
          />

          <SpotPhotosCard spotId={spot.id} />
          <SpotSessionsCard spotId={spot.id} />

          <OpeningHoursCard hoursStatus={spot.hours_status} hours={spot.opening_hours} />

          <View style={styles.card}>
            <View style={styles.reminderRow}>
              <View style={styles.reminderText}>
                <Text style={styles.heading}>Opening reminder</Text>
                <Text style={styles.muted}>
                  {canRemind
                    ? `Get a notification ${REMINDER_LEAD_MINUTES} minutes before ${spot.name} opens.`
                    : FAILURE_MESSAGES[remindersSupported ? 'no_schedule' : 'unsupported']}
                </Text>
              </View>
              <Switch
                accessibilityLabel="Remind me when this spot opens"
                value={reminderOn}
                onValueChange={toggleReminder}
                disabled={!canRemind || !favoriteReady || updatingReminder}
              />
            </View>
            {reminderMessage ? <Text accessibilityLiveRegion="polite" style={styles.message}>{reminderMessage}</Text> : null}
          </View>

          <Link href={`/spots/${spot.id}/reviews`} style={styles.link}>Ratings & reviews ›</Link>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { padding: 20, gap: 12, backgroundColor: 'white', borderRadius: 16 },
  link: { color: '#2463a0', fontSize: 16, fontWeight: '600' },
  heading: { fontSize: 18, fontWeight: '700', color: '#142d4e' },
  muted: { color: '#7a8797' },
  message: { color: '#2463a0', flexShrink: 1 },
  favoriteRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 12 },
  reminderRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  reminderText: { flex: 1, gap: 4 },
});

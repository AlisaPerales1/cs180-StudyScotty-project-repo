import MapView, { Marker } from 'react-native-maps';
import { spotBusyness } from '../lib/spots';

export const UCR_REGION = {
  latitude: 33.9737,
  longitude: -117.3281,
  latitudeDelta: 0.015,
  longitudeDelta: 0.015,
};

/**
 * The UCR campus map with a pin for each spot, colored by how busy it is
 * right now. Tapping a pin shows the spot's name; tapping that label calls
 * onSelectSpot.
 * @param {{
 *   spots?: import('../api/spots').SpotPin[],
 *   onSelectSpot?: (spot: import('../api/spots').SpotPin) => void,
 * }} props
 */
export default function CampusMap({ spots = [], onSelectSpot }) {
  return (
    <MapView
      style={{ height: 320, width: '100%', borderRadius: 16 }}
      initialRegion={UCR_REGION}
      showsUserLocation
      accessibilityLabel="Map of the UCR campus"
    >
      {spots.map((spot) => {
        const busyness = spotBusyness(spot);
        return (
          <Marker
            // Android keeps a pin's first color, so a new level gets a new pin.
            key={`${spot.id}-${spot.busyness_level ?? 'unknown'}`}
            identifier={String(spot.id)}
            coordinate={{ latitude: Number(spot.latitude), longitude: Number(spot.longitude) }}
            pinColor={busyness.color}
            title={spot.name}
            description={`${busyness.label} · Tap for details`}
            onCalloutPress={() => onSelectSpot?.(spot)}
          />
        );
      })}
    </MapView>
  );
}

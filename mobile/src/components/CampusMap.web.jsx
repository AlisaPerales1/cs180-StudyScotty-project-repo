import { Text, View } from 'react-native';

/**
 * react-native-maps has no web version; the discovery list below still shows
 * every spot. Accepts the same props as the native map.
 * @param {{ spots?: unknown[], onSelectSpot?: (spot: any) => void }} _props
 */
export default function CampusMap(_props) {
  return (
    <View style={{ padding: 24, backgroundColor: '#e5edf6', borderRadius: 16 }}>
      <Text>Open StudyScotty on iOS or Android to explore the campus map.</Text>
    </View>
  );
}

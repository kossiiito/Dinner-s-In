import Constants from 'expo-constants';

/**
 * True when running inside the Expo Go client (not a Dev Client / standalone build).
 * Push notifications and native IAP are limited or unavailable here.
 */
export function isExpoGo(): boolean {
  return (
    Constants.appOwnership === 'expo' ||
    Constants.executionEnvironment === 'storeClient'
  );
}

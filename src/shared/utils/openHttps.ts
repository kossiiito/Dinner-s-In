import { Linking } from 'react-native';

export function openHttps(url: string) {
  if (url.startsWith('https://')) void Linking.openURL(url);
}

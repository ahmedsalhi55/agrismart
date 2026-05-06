import { Alert, Platform } from 'react-native';

/**
 * Simple success/info dialog. RN Web's Alert is unreliable; use `window.alert` on web.
 */
export function showInfoDialog(message, title) {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined') {
      window.alert(title ? `${title}\n\n${message}` : message);
    }
    return;
  }
  if (title) Alert.alert(title, message);
  else Alert.alert(message);
}

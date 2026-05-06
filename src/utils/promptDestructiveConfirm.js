import { Alert, Platform } from 'react-native';

/**
 * Cross-platform destructive confirmation. RN Web's Alert.alert with buttons is unreliable;
 * use `window.confirm` on web.
 */
export function promptDestructiveConfirm({ title, message, cancelText, confirmText, onConfirm }) {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined') {
      const ok = window.confirm(`${title}\n\n${message}`);
      if (ok) onConfirm();
    }
    return;
  }
  Alert.alert(title, message, [
    { text: cancelText, style: 'cancel' },
    { text: confirmText, style: 'destructive', onPress: onConfirm },
  ]);
}

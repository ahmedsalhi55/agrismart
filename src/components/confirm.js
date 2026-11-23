import { useCallback, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { PrimaryButton } from './PrimaryButton';
import { T } from './agri';
import { t } from '../i18n/strings';
import { colors } from '../theme/colors';
import { layout } from '../theme/layout';
import { spacing } from '../theme/spacing';

/**
 * A confirmation the app draws itself, the same on Android, iOS and web. The browser's
 * own `confirm()` is dropped silently by some embedded browsers (it answered "no" and
 * nothing was deleted), and the system alert looked unlike the rest of the app.
 *
 *   const [confirm, confirmSheet] = useConfirm(language);
 *   if (await confirm({ title, message })) remove();
 *   …render {confirmSheet} once in the screen.
 */
export function useConfirm(language) {
  const [req, setReq] = useState(null);
  const resolver = useRef(null);

  const confirm = useCallback(
    (opts) =>
      new Promise((resolve) => {
        resolver.current = resolve;
        setReq(opts);
      }),
    []
  );

  const close = (answer) => {
    resolver.current?.(answer);
    resolver.current = null;
    setReq(null);
  };

  const sheet = (
    <Modal visible={!!req} transparent animationType="fade" onRequestClose={() => close(false)}>
      {/* the modal renders outside the screen tree: set the reading direction here */}
      <View style={[styles.root, { direction: language === 'ar' ? 'rtl' : 'ltr' }]}>
        <Pressable style={styles.backdrop} onPress={() => close(false)} accessibilityRole="button" accessibilityLabel={t(language, 'common.cancel')} />
        <View style={styles.sheet} accessibilityViewIsModal>
          <View style={styles.icon}>
            <Ionicons name={req?.icon || 'trash-outline'} size={24} color={colors.danger} />
          </View>
          <T language={language} variant="heading" accessibilityRole="header">
            {req?.title}
          </T>
          {req?.message ? (
            <T language={language} variant="body" style={{ color: colors.textMuted }}>
              {req.message}
            </T>
          ) : null}
          <View style={styles.actions}>
            <PrimaryButton title={req?.confirmText || t(language, 'common.delete')} variant="dangerFill" icon="trash-outline" onPress={() => close(true)} language={language} />
            <PrimaryButton title={t(language, 'common.cancel')} variant="quiet" onPress={() => close(false)} language={language} />
          </View>
        </View>
      </View>
    </Modal>
  );

  return [confirm, sheet];
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(14, 36, 25, 0.55)' },
  sheet: {
    backgroundColor: colors.background,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: layout.screenPadding,
    paddingTop: spacing.lg,
    paddingBottom: spacing.xl,
    gap: spacing.sm,
    width: '100%',
    maxWidth: layout.maxContentWidth,
    alignSelf: 'center',
  },
  icon: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.dangerSoft, marginBottom: spacing.xs },
  actions: { gap: spacing.xs, marginTop: spacing.md },
});

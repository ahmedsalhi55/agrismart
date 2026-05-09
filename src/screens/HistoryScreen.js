import { FlatList, Image, SafeAreaView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Card } from '../components/Card';
import { EmptyState } from '../components/EmptyState';
import { ScreenBackground } from '../components/ScreenBackground';
import { SectionHeader } from '../components/SectionHeader';
import { useApp } from '../context/AppContext';
import { t } from '../i18n/strings';
import { promptDestructiveConfirm } from '../utils/promptDestructiveConfirm';
import { colors } from '../theme/colors';
import { layout } from '../theme/layout';
import { radius, spacing } from '../theme/spacing';

const TRASH_RED = '#E53E3E';

export function HistoryScreen({ navigation }) {
  const { language, history, removeDiagnosis, clearDiagnoses } = useApp();
  const align = language === 'ar' ? 'right' : 'left';
  const direction = language === 'ar' ? 'rtl' : 'ltr';
  const textAlignStyle = { textAlign: align, writingDirection: direction };

  function confirmDeleteItem(item) {
    const id = item?.id;
    if (id == null) return;
    promptDestructiveConfirm({
      title: t(language, 'deleteAnalysisTitle'),
      message: t(language, 'deleteAnalysisMessage'),
      cancelText: t(language, 'cancel'),
      confirmText: t(language, 'confirmDelete'),
      onConfirm: () => {
        removeDiagnosis(id);
      },
    });
  }

  function confirmClearAll() {
    promptDestructiveConfirm({
      title: t(language, 'clearAllTitle'),
      message: t(language, 'clearAllMessage'),
      cancelText: t(language, 'cancel'),
      confirmText: t(language, 'confirmDelete'),
      onConfirm: () => {
        clearDiagnoses();
      },
    });
  }

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.container}>
        <View style={styles.headerRow}>
          <View style={styles.headerTitleWrap}>
            <SectionHeader title={t(language, 'recentHistory')} align={align} />
          </View>
          {history.length > 0 ? (
            <TouchableOpacity onPress={confirmClearAll} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Text style={styles.clearAllText}>{t(language, 'clearAllHistory')}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
        {history.length === 0 ? (
          <View style={styles.listContainer}>
            <EmptyState title={t(language, 'historyEmptyTitle')} subtitle={t(language, 'historyEmptySubtitle')} align={align} />
          </View>
        ) : (
          <FlatList
            data={history}
            keyExtractor={(item) => item.id}
            style={styles.listContainer}
            contentContainerStyle={styles.list}
            renderItem={({ item }) => (
              <View style={styles.row}>
                <TouchableOpacity
                  style={styles.rowMain}
                  onPress={() => navigation.navigate('Result', { diagnosis: item })}
                  activeOpacity={0.85}
                >
                  <Card style={styles.card}>
                    <Image source={{ uri: item.imageUri }} style={styles.thumbnail} />
                    <View style={styles.cardContent}>
                      <Text style={[styles.title, textAlignStyle]}>
                        {item.plantName?.[language] || item.plantName?.fr || item.problemName?.[language] || item.problemName?.fr || ''}
                      </Text>
                      <Text style={[styles.date, textAlignStyle]}>
                        {new Date(item.createdAt).toLocaleDateString()}
                      </Text>
                    </View>
                  </Card>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => confirmDeleteItem(item)}
                  style={styles.trashWrap}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  accessibilityRole="button"
                  accessibilityLabel={t(language, 'confirmDelete')}
                >
                  <Ionicons name="trash-outline" size={24} color={TRASH_RED} />
                </TouchableOpacity>
              </View>
            )}
          />
        )}
        </View>
      </SafeAreaView>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  container: {
    flex: 1,
    backgroundColor: 'transparent',
    paddingHorizontal: layout.screenPadding,
    paddingVertical: layout.screenPadding,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    maxWidth: layout.maxContentWidth,
    alignSelf: 'center',
    gap: spacing.sm,
    marginBottom: spacing.xs,
  },
  headerTitleWrap: {
    flexShrink: 1,
  },
  clearAllText: {
    color: TRASH_RED,
    fontWeight: '700',
    fontSize: 14,
    flexShrink: 0,
  },
  listContainer: {
    width: '100%',
    maxWidth: layout.maxContentWidth,
    alignSelf: 'center',
  },
  list: {
    gap: spacing.md,
    paddingBottom: spacing.lg,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  rowMain: {
    flex: 1,
    minWidth: 0,
  },
  trashWrap: {
    paddingHorizontal: spacing.xs,
    paddingVertical: spacing.sm,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 2,
    elevation: 4,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    flex: 1,
  },
  thumbnail: {
    width: 70,
    height: 70,
    borderRadius: radius.md,
  },
  cardContent: {
    flex: 1,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
  },
  date: {
    marginTop: spacing.xs,
    fontSize: 12,
    color: colors.textMuted,
  },
});

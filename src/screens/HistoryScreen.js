import { FlatList, Image, SafeAreaView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Card } from '../components/Card';
import { EmptyState } from '../components/EmptyState';
import { SectionHeader } from '../components/SectionHeader';
import { useApp } from '../context/AppContext';
import { t } from '../i18n/strings';
import { colors } from '../theme/colors';
import { layout } from '../theme/layout';
import { radius, spacing } from '../theme/spacing';

export function HistoryScreen({ navigation }) {
  const { language, history } = useApp();
  const align = language === 'ar' ? 'right' : 'left';
  const direction = language === 'ar' ? 'rtl' : 'ltr';
  const textAlignStyle = { textAlign: align, writingDirection: direction };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        <View style={styles.header}>
          <SectionHeader title={t(language, 'recentHistory')} align={align} />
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
              <TouchableOpacity onPress={() => navigation.navigate('Result', { diagnosis: item })}>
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
            )}
          />
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  container: {
    flex: 1,
    backgroundColor: colors.background,
    paddingHorizontal: layout.screenPadding,
    paddingVertical: layout.screenPadding,
  },
  header: {
    width: '100%',
    maxWidth: layout.maxContentWidth,
    alignSelf: 'center',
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
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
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

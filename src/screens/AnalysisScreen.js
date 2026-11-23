import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Image, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { ScreenBackground } from '../components/ScreenBackground';
import { PrimaryButton } from '../components/PrimaryButton';
import { StackBackButton } from '../components/StackBackButton';
import { T } from '../components/agri';
import { Contours } from '../components/organic';
import { useApp } from '../context/AppContext';
import { SpeakButton } from '../components/voice';
import { cropName } from '../agri/crops';
import { MAX_QUEUED } from '../agri/queue';
import { diagnosePhoto } from '../services/diagnose';
import { attachDiagnosis } from '../services/fieldChecks';
import { analysisFailure, retryLater } from '../utils/analysisErrors';
import { internetReachable } from '../services/connectivity';
import { t, tf } from '../i18n/strings';
import { colors } from '../theme/colors';
import { layout } from '../theme/layout';
import { radius, spacing } from '../theme/spacing';

/** Render's free tier sleeps; a first request can take ~a minute. Say so after this long. */
const SLOW_AFTER_MS = 8000;

/** The three things that make a usable photo — the same tips as on the Diagnose screen. */
const PHOTO_TIPS = [
  ['leaf', 'dx.tip1'],
  ['sunny', 'dx.tip2'],
  ['scan-outline', 'dx.tip3'],
];

/**
 * A refused photo → what happened, in plain words, then how to retake it (the tips
 * follow on screen and in the spoken text). One message per reason from the server.
 */
function photoMessage(reason, crop, language) {
  if (reason === 'not_this_crop' && crop) {
    return { title: t(language, 'bad.otherCropTitle'), body: tf(language, 'bad.otherCropBody', { crop: cropName(crop, language) }) };
  }
  if (reason === 'low_confidence') return { title: t(language, 'bad.unclearTitle'), body: t(language, 'bad.unclearBody') };
  // Pl@ntNet looked and could not tell (backend): may also be a healthy leaf.
  if (reason === 'unsure') return { title: t(language, 'bad.unsureTitle'), body: t(language, 'bad.unsureBody') };
  return { title: t(language, 'bad.notLeafTitle'), body: t(language, 'bad.notLeafBody') };
}

export function AnalysisScreen({ navigation, route }) {
  const { image, crop = null, fieldCheckId = null } = route.params || {};
  const { language, authToken, addDiagnosis, queuePhoto, sharePhotos } = useApp();
  const [slow, setSlow] = useState(false);
  // null while analysing; otherwise what to show instead of a result:
  // { title, body, kind } — kind 'photo' | 'queued' | 'stop'
  const [outcome, setOutcome] = useState(null);
  const scan = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(scan, { toValue: 1, duration: 1600, easing: Easing.inOut(Easing.quad), useNativeDriver: true })
    );
    loop.start();
    return () => loop.stop();
  }, [scan]);

  useEffect(() => {
    let cancelled = false;
    const slowTimer = setTimeout(() => !cancelled && setSlow(true), SLOW_AFTER_MS);

    const run = async () => {
      if (!image) {
        navigation.goBack();
        return;
      }
      try {
        const diagnosis = await diagnosePhoto({ image, crop, authToken, share: sharePhotos === true });
        if (cancelled) return;
        // Saved automatically — the old flow lost every diagnosis nobody tapped "save" on.
        const saved = await addDiagnosis(diagnosis);
        // sent by the satellite tab: the photo's answer is that check's AI suggestion
        if (fieldCheckId) await attachDiagnosis(fieldCheckId, saved).catch(() => {});
        navigation.replace('Result', { diagnosisId: saved.id, diagnosis: saved });
      } catch (error) {
        if (cancelled) return;
        let failure = analysisFailure(error);
        // No answer from our server: is it the farmer's internet, or our service?
        if (failure.kind === 'offline' && (await internetReachable())) failure = { kind: 'server' };
        if (cancelled) return;
        if (failure.kind === 'photo' && failure.reason === 'unsupported_crop') {
          // a Pl@ntNet-only crop on a server without Pl@ntNet: not the photo, and retrying won't help
          setOutcome({ kind: 'stop', title: t(language, 'bad.unsupportedTitle'), body: t(language, 'bad.unsupportedBody') });
        } else if (failure.kind === 'photo') {
          setOutcome({ kind: 'photo', ...photoMessage(failure.reason, crop, language) });
        } else if (retryLater(failure)) {
          // No signal in the field, or the service is down: keep the photo, analyse it later.
          const q = await queuePhoto({ image, crop });
          if (cancelled) return;
          setOutcome(
            q.ok
              ? {
                  kind: 'queued',
                  title: t(language, failure.kind === 'offline' ? 'queue.savedOfflineTitle' : 'queue.savedServerTitle'),
                  body: t(language, failure.kind === 'offline' ? 'queue.savedOffline' : 'queue.savedServer'),
                }
              : { kind: 'stop', title: t(language, 'queue.fullTitle'), body: tf(language, 'queue.full', { n: MAX_QUEUED }) }
          );
        } else {
          setOutcome({
            kind: 'stop',
            title: t(language, 'an.waitTitle'),
            body: t(language, failure.kind === 'guestLimit' ? 'an.guestLimit' : 'rateLimit'),
          });
        }
      } finally {
        clearTimeout(slowTimer);
      }
    };

    run();
    return () => {
      cancelled = true;
      clearTimeout(slowTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [image, crop, authToken]);

  const translateY = scan.interpolate({ inputRange: [0, 1], outputRange: [0, 276] });

  return (
    <ScreenBackground style={{ backgroundColor: colors.forest }}>
      <Contours seed={9} />
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <View style={styles.content}>
          {image?.uri ? (
            <View style={styles.frame}>
              <Image source={{ uri: image.uri }} style={styles.photo} resizeMode="cover" />
              {!outcome ? <Animated.View style={[styles.scanLine, { transform: [{ translateY }] }]} /> : null}
            </View>
          ) : null}

          {outcome ? (
            <View style={styles.message} accessibilityRole="alert">
              {outcome.kind === 'queued' ? <Ionicons name="cloud-offline" size={30} color={colors.lime} /> : null}
              <T language={language} variant="title" style={{ color: colors.textOnDark }}>
                {outcome.title}
              </T>
              <T language={language} variant="body" style={{ color: colors.textOnDark }}>
                {outcome.body}
              </T>
              {outcome.kind === 'photo'
                ? PHOTO_TIPS.map(([icon, key]) => (
                    <View key={key} style={styles.tip}>
                      <Ionicons name={icon} size={22} color={colors.lime} />
                      <T language={language} variant="bodyStrong" style={{ flex: 1, color: colors.textOnDark }}>
                        {t(language, key)}
                      </T>
                    </View>
                  ))
                : null}
              {/* Read aloud on arrival: many farmers don't read. */}
              <SpeakButton
                text={[
                  `${outcome.title}.`,
                  outcome.body,
                  ...(outcome.kind === 'photo' ? PHOTO_TIPS.map(([, key]) => `${t(language, key)}.`) : []),
                ].join(' ')}
                language={language}
                dark
                autoPlay
              />
              {outcome.kind === 'queued' ? (
                <PrimaryButton
                  title={t(language, 'queue.toNotebook')}
                  variant="lime"
                  icon="journal"
                  onPress={() => navigation.popTo('MainTabs', { screen: 'Notebook' })}
                />
              ) : (
                <PrimaryButton title={t(language, 'res.newPhoto')} variant="lime" icon="camera" onPress={() => navigation.goBack()} />
              )}
            </View>
          ) : (
            <View style={styles.message} accessibilityLiveRegion="polite">
              <ActivityIndicator color={colors.lime} />
              <T language={language} variant="heading" style={{ textAlign: 'center', color: colors.textOnDark }}>
                {t(language, 'an.analysing')}
              </T>
              {slow ? (
                <T language={language} variant="small" style={{ textAlign: 'center', color: colors.textOnDarkMuted }}>
                  {t(language, 'an.slow')}
                </T>
              ) : null}
            </View>
          )}
        </View>
        <StackBackButton />
      </SafeAreaView>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: layout.screenPadding,
    gap: spacing.lg,
    width: '100%',
    maxWidth: layout.maxContentWidth,
    alignSelf: 'center',
  },
  frame: { height: 280, borderRadius: 28, overflow: 'hidden', backgroundColor: colors.forestDeep, borderWidth: 1, borderColor: 'rgba(198,224,92,0.35)' },
  photo: { width: '100%', height: '100%' },
  scanLine: { position: 'absolute', left: 0, right: 0, height: 3, backgroundColor: colors.lime, shadowColor: colors.lime, shadowOpacity: 0.9, shadowRadius: 10 },
  message: { gap: spacing.sm, alignItems: 'stretch' },
  tip: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});

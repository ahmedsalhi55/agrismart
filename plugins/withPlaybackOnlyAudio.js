/**
 * expo-audio's Android manifest asks for the microphone (RECORD_AUDIO) and declares
 * a recording service and a lock-screen media service. AgriSmart only *plays* its
 * bundled voice, so a farmer should never see a microphone permission, and the store
 * listing should not declare foreground-service types the app never uses.
 *
 * This removes, at manifest-merge time:
 *   - RECORD_AUDIO, FOREGROUND_SERVICE_MICROPHONE, FOREGROUND_SERVICE_MEDIA_PLAYBACK
 *   - expo.modules.audio.service.AudioRecordingService (recording only)
 *   - expo.modules.audio.service.AudioControlsService (only started by
 *     `player.setActiveForLockScreen(true)`, which the app never calls)
 *
 * If lock-screen controls or recording are ever wanted, delete this plugin.
 */
const { withAndroidManifest } = require('expo/config-plugins');

const BLOCKED = [
  'android.permission.RECORD_AUDIO',
  'android.permission.FOREGROUND_SERVICE_MICROPHONE',
  'android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK',
];
const SERVICES = ['expo.modules.audio.service.AudioRecordingService', 'expo.modules.audio.service.AudioControlsService'];

module.exports = function withPlaybackOnlyAudio(config) {
  config.android = config.android || {};
  config.android.blockedPermissions = [...new Set([...(config.android.blockedPermissions || []), ...BLOCKED])];
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    manifest.$ = manifest.$ || {};
    manifest.$['xmlns:tools'] = manifest.$['xmlns:tools'] || 'http://schemas.android.com/tools';
    const app = manifest.application?.[0];
    if (app) {
      app.service = app.service || [];
      for (const name of SERVICES) {
        if (!app.service.some((s) => s.$?.['android:name'] === name)) {
          app.service.push({ $: { 'android:name': name, 'tools:node': 'remove' } });
        }
      }
    }
    return cfg;
  });
};

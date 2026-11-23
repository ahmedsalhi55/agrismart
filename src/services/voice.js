/**
 * One voice for the whole app.
 *
 * Every sentence is read by a cloud neural voice (Azure, through our backend —
 * Tunisian Arabic and French, see src/services/tts.js): clear, identical on every
 * phone, nothing to configure. Text changes every day (weather, numbers, the
 * farmer's own tasks), so it is synthesised on demand and cached — on the server for
 * everyone, on the phone for offline replay.
 *
 * Smooth reading (2026-11-21): each message is one recording (its sentences flow with
 * no join; clip-per-sentence clicked between sentences), synthesised with the text
 * around it as context; the highlight follows the server's sentence timings; the next
 * message is loaded while one plays; and one reading keeps one voice — once the cloud
 * voice has spoken, a failed message is retried rather than handed to the phone's
 * voice (two voices alternating was what sounded robotic).
 *
 * Without internet (or if the service is down) a sentence is read by the phone's own
 * engine instead; that path keeps the earlier fixes: engine warmed at launch, bare
 * language code on Android ("fr", not "fr-FR"), text cleaned by `speakable()`.
 *
 * A press always interrupts what is playing; screens subscribe with `useVoice()` to
 * highlight the sentence being read. Pause = stop + resume from the same sentence.
 */
import { useSyncExternalStore } from 'react';
import { Linking, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Speech from 'expo-speech';
import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import { engineLanguage, pickVoice, speakable, voiceMissing } from '../agri/speech';
import { cloudSpeech, retryCloudSoon } from './tts';

export const RATES = { normal: 0.95, slow: 0.72 }; // phone engine
const CLIP_RATES = { normal: 1, slow: 0.82 }; // cloud voice (pitch-corrected)
const RATE_KEY = 'agrismart_voice_rate_v1';
const AUTO_KEY = 'agrismart_voice_autoread_v1'; // '1' | '0' — default on
const AUTO_DAY_KEY = 'agrismart_voice_autoread_day_v1'; // last day the briefing auto-played

let state = {
  status: 'idle', // idle | loading | playing | paused
  key: null, // which text is loaded (owner-chosen id)
  seg: 0, // segment index
  sent: 0, // sentence index within the segment
  rate: 'normal',
  missing: null, // 'ar' | 'fr' when the phone has no (working) voice for it
  lastKey: null, // the most recent content asked to play — where to show `missing`
  // Read aloud without being asked (Today once a day, each diagnosis result): many
  // farmers can't read the screen at all. On by default; a switch in Settings.
  autoRead: true,
};
const listeners = new Set();
let current = null; // { key, language, segments: string[][] }
let gen = 0; // bumps on every start/stop; callbacks from older runs are ignored
let voices = null;
let voicesPromise = null;

function set(patch) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

const subscribe = (l) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const snapshot = () => state;

/** Subscribe a component to the shared player state. */
export function useVoice() {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

const speechAvailable = () => Platform.OS !== 'web' || (typeof window !== 'undefined' && 'speechSynthesis' in window);

/**
 * Load the voice list once. On Android this also starts the TTS engine, so the
 * first press speaks immediately instead of after a cold start. Waits at most
 * 1.5 s, once (some browsers never fire `voiceschanged`); a list that arrives
 * later is still picked up.
 */
export function warmUpVoices() {
  AsyncStorage.getItem(RATE_KEY)
    .then((r) => {
      if (r && RATES[r] && r !== state.rate) set({ rate: r });
    })
    .catch(() => {});
  AsyncStorage.getItem(AUTO_KEY)
    .then((v) => {
      if (v === '0' && state.autoRead) set({ autoRead: false });
    })
    .catch(() => {});
  if (!speechAvailable()) return Promise.resolve([]);
  if (!voicesPromise) {
    const fetching = Speech.getAvailableVoicesAsync()
      .then((v) => {
        if (Array.isArray(v)) voices = v;
        return voices || [];
      })
      .catch(() => voices || []);
    voicesPromise = Promise.race([fetching, new Promise((r) => setTimeout(() => r(voices || []), 1500))]);
  }
  return voicesPromise;
}

async function optionsFor(language) {
  await warmUpVoices();
  const opts = { language: engineLanguage(language, Platform.OS), rate: RATES[state.rate], pitch: 1 };
  // Android: let the engine use its own installed default for the language — a
  // listed voice may be "not installed" and would play silence. iOS/web: choose.
  if (Platform.OS !== 'android') {
    const v = pickVoice(voices, language);
    if (v?.identifier) opts.voice = v.identifier;
  }
  return opts;
}

let audioModeSet = false;
let abortCurrent = null; // cancels the clip or utterance in flight

function release(p) {
  try {
    p.pause();
  } catch {
    /* already gone */
  }
  try {
    p.remove();
  } catch {
    /* already gone */
  }
}

/**
 * Play one loaded message clip to its end. `marks` (seconds) say where each sentence
 * starts: the highlight follows the audio, and `fromSent` starts mid-message (seek).
 * `onSent(i)` is called as each sentence begins. Resolves true when it finished,
 * false if cut.
 */
function runClip(player, my, { marks = [0], fromSent = 0, onSent } = {}) {
  return new Promise((resolve) => {
    let done = false;
    let sub = null;
    let guard = null;
    let shown = -1;
    const end = (ok) => {
      if (done) return;
      done = true;
      sub?.remove();
      clearTimeout(guard);
      abortCurrent = null;
      resolve(ok);
    };
    const sentAt = (time) => {
      let i = 0;
      for (let k = 0; k < marks.length; k += 1) if (marks[k] != null && marks[k] <= time + 0.08) i = k;
      return Math.max(i, fromSent);
    };
    const show = (i) => {
      if (i !== shown) {
        shown = i;
        onSent?.(i);
      }
    };
    abortCurrent = () => end(false);
    sub = player.addListener('playbackStatusUpdate', (st) => {
      if (my !== gen) end(false);
      else if (st.didJustFinish) end(true);
      else if (typeof st.currentTime === 'number') show(sentAt(st.currentTime));
    });
    try {
      player.setPlaybackRate(CLIP_RATES[state.rate], 'high');
    } catch {
      /* rate not supported: play at normal speed */
    }
    show(fromSent);
    const start = fromSent > 0 && marks[fromSent] != null ? Math.max(0, marks[fromSent] - 0.05) : 0;
    Promise.resolve(start ? player.seekTo(start) : null)
      .catch(() => {})
      .then(() => {
        if (!done) player.play();
      });
    // never hang on a clip that fails to report its end (a message is ≤ 1 500 chars)
    guard = setTimeout(() => end(true), 180000);
  });
}

/** One sentence through the phone's engine (fallback). Resolves true if spoken. */
function speakDevice(text, opts, my) {
  return new Promise((resolve) => {
    let done = false;
    const end = (ok) => {
      if (done) return;
      done = true;
      abortCurrent = null;
      resolve(ok);
    };
    abortCurrent = () => {
      Speech.stop().catch(() => {});
      end(false);
    };
    Speech.speak(text, {
      ...opts,
      onDone: () => end(my === gen),
      onStopped: () => end(false),
      onError: () => end(false),
    });
  });
}

/**
 * Play `segments` (arrays of display sentences) from a position. `key` identifies
 * the content; components compare it with `state.key` to know they are active.
 *
 * Each segment (a message) is one cloud clip: its sentences flow inside one recording.
 * Starting mid-message plays the same clip from that sentence's mark.
 */
export async function play(key, language, segments, from = { seg: 0, sent: 0 }) {
  const my = ++gen;
  abortCurrent?.();
  current = { key, language, segments };
  set({ status: 'loading', key, lastKey: key, seg: from.seg, sent: from.sent, missing: null });
  Speech.stop().catch(() => {});
  if (!audioModeSet) {
    audioModeSet = true;
    // play even with the iPhone's silent switch on; lower other audio meanwhile
    setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'duckOthers', shouldPlayInBackground: false }).catch(() => {});
  }

  // Every message of the content, with what each sentence says (cleaned for speech).
  // Built from the whole content, so a message's context (the text around it, part of
  // its cache id) is the same wherever the reading starts.
  const units = [];
  segments.forEach((sents, s) => {
    const lines = [];
    sents.forEach((text, i) => {
      const said = String(text || '').trim() ? speakable(text, language) : '';
      if (said) lines.push({ sent: i, said });
    });
    if (lines.length) units.push({ seg: s, lines });
  });
  const firstUnit = units.findIndex((u) => u.seg >= from.seg);
  if (firstUnit < 0) {
    set({ status: 'idle', key: null });
    return;
  }
  const startLine = (u) => (u.seg === from.seg ? Math.max(0, u.lines.findIndex((l) => l.sent >= from.sent)) : 0);
  const todo = units.slice(firstUnit);

  let deviceOpts = null;
  let deviceTried = 0;
  let deviceFailed = 0;
  retryCloudSoon(); // a press is a good moment to try the network again

  let cloudSpoke = false; // the cloud voice has spoken in this reading
  const ask = (j) => {
    const k = firstUnit + j;
    const u = units[k];
    const prev = units[k - 1]?.lines.slice(-1)[0]?.said || '';
    const next = units[k + 1]?.lines[0]?.said || '';
    return cloudSpeech(language, u.lines.map((l) => l.said), { prev, next });
  };
  const fetches = new Map();
  const fetchAt = (j) => {
    if (j >= todo.length) return null;
    if (!fetches.has(j)) {
      fetches.set(
        j,
        ask(j).then((r) => {
          if (r || !cloudSpoke || my !== gen) return r;
          // one voice per reading: the cloud worked a moment ago, so try again once
          // (a timeout or a busy server) instead of switching to the phone's voice
          retryCloudSoon();
          return ask(j);
        })
      );
    }
    return fetches.get(j);
  };
  // The next message's clip is loaded while the current one plays, so it starts at once.
  const players = new Map();
  const playerAt = (j) => {
    if (j >= todo.length) return Promise.resolve(null);
    if (!players.has(j)) {
      players.set(
        j,
        Promise.resolve(fetchAt(j)).then((r) => {
          if (!r || my !== gen) return null;
          try {
            return { player: createAudioPlayer(r.source, { updateInterval: 100 }), marks: r.marks };
          } catch {
            return null;
          }
        })
      );
    }
    return players.get(j);
  };
  const releaseAll = () => players.forEach((p) => p.then((x) => x && release(x.player)).catch(() => {}));

  set({ status: 'playing' });
  for (let j = 0; j < todo.length; j += 1) {
    const u = todo[j];
    if (my !== gen) return releaseAll();
    const pending = playerAt(j);
    fetchAt(j + 1);
    const clip = await pending;
    playerAt(j + 1); // preload the next message while this one plays
    if (my !== gen) return releaseAll();
    const begin = j === 0 ? startLine(u) : 0;
    set({ seg: u.seg, sent: u.lines[begin].sent, status: 'playing' });
    if (clip) {
      cloudSpoke = true;
      const ok = await runClip(clip.player, my, {
        marks: clip.marks,
        fromSent: begin,
        onSent: (i) => {
          if (my === gen && u.lines[i]) set({ seg: u.seg, sent: u.lines[i].sent });
        },
      });
      release(clip.player);
      players.delete(j);
      if (ok) continue;
      if (my !== gen) return releaseAll();
      // the clip failed to play: read this message with the phone instead
    }
    if (!speechAvailable()) continue;
    if (!deviceOpts) {
      if (Platform.OS === 'web') await new Promise((r) => setTimeout(r, 60)); // Chrome drops speak() right after cancel()
      deviceOpts = await optionsFor(language);
      if (my !== gen) return releaseAll();
    }
    for (let i = begin; i < u.lines.length; i += 1) {
      if (my !== gen) return releaseAll();
      set({ seg: u.seg, sent: u.lines[i].sent });
      deviceTried += 1;
      if (!(await speakDevice(u.lines[i].said, deviceOpts, my))) {
        if (my !== gen) return releaseAll();
        deviceFailed += 1;
      }
    }
  }
  releaseAll();
  if (my !== gen) return;
  gen += 1;
  // Only the phone-voice fallback can be "missing" (offline and no voice installed).
  const missing = deviceTried > 0 && (deviceFailed === deviceTried || voiceMissing(voices, language)) ? language : null;
  set({ status: 'idle', key: null, seg: 0, sent: 0, missing });
}

/** Stop and forget. Pass a key to stop only if that content is the one playing. */
export function stop(key) {
  if (key && state.key !== key) return;
  if (state.status === 'idle' && !state.key) return;
  gen += 1;
  current = null;
  abortCurrent?.();
  Speech.stop().catch(() => {});
  set({ status: 'idle', key: null, seg: 0, sent: 0 });
}

/** Stop every run whose key starts with `prefix` (e.g. when a screen loses focus). */
export function stopPrefix(prefix) {
  if (state.key && state.key.startsWith(prefix)) stop();
}

export function pause() {
  if (state.status !== 'playing' && state.status !== 'loading') return;
  gen += 1;
  abortCurrent?.();
  Speech.stop().catch(() => {});
  set({ status: 'paused' });
}

export function resume() {
  if (!current) return;
  play(current.key, current.language, current.segments, { seg: state.seg, sent: state.sent });
}

/** Jump to a segment (clamped). */
export function jump(seg) {
  if (!current) return;
  const n = current.segments.length;
  const target = Math.max(0, Math.min(n - 1, seg));
  play(current.key, current.language, current.segments, { seg: target, sent: 0 });
}

export const next = () => jump(state.seg + 1);
export const prev = () => jump(state.sent > 0 ? state.seg : state.seg - 1);

/** Set 'normal' | 'slow' (remembered on the phone); restarts the current sentence. */
export function setRate(rate) {
  if (!RATES[rate] || rate === state.rate) return;
  set({ rate });
  AsyncStorage.setItem(RATE_KEY, rate).catch(() => {});
  if (current && (state.status === 'playing' || state.status === 'loading')) {
    play(current.key, current.language, current.segments, { seg: state.seg, sent: state.sent });
  }
}

export const toggleRate = () => setRate(state.rate === 'normal' ? 'slow' : 'normal');

/** Turn automatic reading on or off (remembered). */
export function setAutoRead(on) {
  set({ autoRead: Boolean(on) });
  AsyncStorage.setItem(AUTO_KEY, on ? '1' : '0').catch(() => {});
}

/**
 * Whether something may start talking on its own now. Not on web: browsers block
 * sound that the user didn't start, and a desk browser isn't a farmer's phone.
 */
export const canAutoRead = () => Platform.OS !== 'web' && state.autoRead && state.status === 'idle';

/** True once per day (phone date): the first time Today opens, it reads itself. */
export async function claimDailyAutoRead(day) {
  if (!canAutoRead()) return false;
  try {
    if ((await AsyncStorage.getItem(AUTO_DAY_KEY)) === day) return false;
    await AsyncStorage.setItem(AUTO_DAY_KEY, day);
  } catch {
    return false;
  }
  return canAutoRead();
}

/** Android: open the phone's text-to-speech settings to install a voice. */
export async function openVoiceSettings() {
  if (Platform.OS !== 'android') return;
  try {
    await Linking.sendIntent('com.android.settings.TTS_SETTINGS');
  } catch {
    Linking.openSettings().catch(() => {});
  }
}

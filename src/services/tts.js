/**
 * Cloud read-aloud: one message (its sentences) → a playable audio source + `marks`,
 * the time (s) where each sentence starts.
 *
 * A message is synthesised in one go, so its sentences follow each other inside one
 * recording — no join, no click (one clip per sentence clicked at every join). The
 * messages around it travel as context (`prev` / `next`) so the joins between
 * messages flow too. Marks drive the sentence highlight and let a reading start
 * mid-message (seek), without synthesising again.
 *
 * The backend (POST /api/tts) caches every message, so the same weather line or advice
 * is synthesised once for every farmer. On phones the mp3 (and its marks) are also
 * kept in the app's cache folder: a message heard once plays again with no network.
 *
 * Returns null whenever the cloud voice can't be had (offline, not configured, quota):
 * the player then reads that message with the phone's own engine. After a failure the
 * cloud is skipped for a minute, so an offline farmer doesn't wait on a timeout for
 * every message.
 */
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { api } from './api';
import { API_BASE_URL } from '../config';

const COOL_DOWN_MS = 60000;
let downUntil = 0;
const known = new Map(); // message key → { source, marks } (memory, this session)

let fs = null;
function fileSystem() {
  if (Platform.OS === 'web') return null;
  if (!fs) {
    try {
      // eslint-disable-next-line global-require
      const { Directory, File, Paths } = require('expo-file-system');
      const dir = new Directory(Paths.cache, 'tts');
      if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
      fs = { dir, File };
    } catch {
      fs = false;
    }
  }
  return fs || null;
}

/*
 * Which voice the server speaks with, per language ("elevenlabs|model|voiceId"). Part of
 * a saved clip's name: after the voice is changed on the server, phones fetch the new
 * voice instead of replaying sentences in the old one. Asked once per session; offline,
 * the last answer stored on the phone is used.
 */
const VOICE_KEY = 'agrismart_tts_voice_v1';
let voiceTags = null;
function voiceTag(language) {
  if (!voiceTags) {
    voiceTags = api
      .get('/api/tts/info', { timeout: 6000 })
      .then(({ data }) => {
        const tag = (l) => [data?.provider, data?.model, data?.voices?.[l]].join('|');
        const tags = { ar: tag('ar'), fr: tag('fr') };
        AsyncStorage.setItem(VOICE_KEY, JSON.stringify(tags)).catch(() => {});
        return tags;
      })
      .catch(async () => {
        voiceTags = null; // ask again next time
        try {
          return JSON.parse((await AsyncStorage.getItem(VOICE_KEY)) || '{}');
        } catch {
          return {};
        }
      });
  }
  return voiceTags.then((t) => t?.[language] || '');
}

/** Two independent 32-bit FNV-1a hashes → a 16-hex-char name for the cached file. */
function localName(key) {
  let a = 0x811c9dc5;
  let b = 0x01000193 ^ 0x9e3779b9;
  for (let i = 0; i < key.length; i += 1) {
    const c = key.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c, 0x01000193 + 2) >>> 0;
  }
  return `m-${a.toString(16).padStart(8, '0')}${b.toString(16).padStart(8, '0')}`;
}

const evenMarks = (n) => Array.from({ length: n }, (_, i) => (i === 0 ? 0 : null));

/**
 * { source, marks } for createAudioPlayer, or null to use the phone's voice.
 * @param sentences  the message's sentences (already cleaned for speech)
 * @param context    { prev, next } the text before and after this message
 */
export async function cloudSpeech(language, sentences, context = {}) {
  const list = (Array.isArray(sentences) ? sentences : [sentences]).filter((s) => String(s || '').trim());
  if (!list.length) return null;
  const ctx = { prev: context.prev || '', next: context.next || '' };
  const k = `${language}|${list.join('\n')}|${ctx.prev}|${ctx.next}`;
  if (known.has(k)) return known.get(k);
  const files = fileSystem();
  // Heard before (even in an earlier session): play the copy on the phone, no network.
  // The name includes the server's voice, so a new voice is fetched, not the old copy.
  let local = null;
  let localMarks = null;
  if (files) {
    const name = localName(`${await voiceTag(language)}|${k}`);
    local = new files.File(files.dir, `${name}.mp3`);
    localMarks = new files.File(files.dir, `${name}.json`);
    if (local.exists) {
      let marks = evenMarks(list.length);
      try {
        if (localMarks.exists) marks = JSON.parse(await localMarks.text());
      } catch {
        /* no marks: highlight the first sentence only */
      }
      const hit = { source: { uri: local.uri }, marks };
      known.set(k, hit);
      return hit;
    }
  }
  if (Date.now() < downUntil) return null;
  try {
    const { data } = await api.post('/api/tts', { lang: language, sentences: list, prev: ctx.prev, next: ctx.next }, { timeout: 20000 });
    const remote = `${API_BASE_URL}${data.url}`;
    const marks = Array.isArray(data.marks) && data.marks.length === list.length ? data.marks : evenMarks(list.length);
    let source = { uri: remote };
    if (local) {
      try {
        await files.File.downloadFileAsync(remote, local);
        localMarks.write(JSON.stringify(marks));
        source = { uri: local.uri };
      } catch {
        /* keep streaming from the server */
      }
    }
    const result = { source, marks };
    known.set(k, result);
    return result;
  } catch {
    downUntil = Date.now() + COOL_DOWN_MS;
    return null;
  }
}

/** Forget the cool-down (e.g. the farmer pressed Listen again after reconnecting). */
export function retryCloudSoon() {
  downUntil = 0;
}

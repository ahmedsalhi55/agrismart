import { createHash } from 'node:crypto';

/**
 * Cloud text-to-speech for the app's read-aloud, behind POST /api/tts.
 *
 * Why server-side: the key never ships in the APK, every farmer gets the same clear
 * voice without configuring their phone, and identical sentences (a governorate's
 * weather line, every fixed advice text) are synthesised once and served to everyone
 * from cache. A daily character budget keeps usage inside the provider's free tier;
 * past it, or without a key, the route answers 503 and the app reads with the
 * phone's own voice.
 *
 * Two providers, same contract (TTS_PROVIDER picks one; otherwise whichever key is set,
 * Azure first):
 *
 *   azure       Azure AI Speech, neural voices. Free F0 tier 0.5 M chars/month, never
 *               bills. Needs a card for a normal account — or Azure for Students.
 *               AZURE_SPEECH_KEY, AZURE_SPEECH_REGION (or AZURE_TTS_ENDPOINT),
 *               AZURE_TTS_VOICE_AR (ar-TN-ReemNeural, Tunisian), AZURE_TTS_VOICE_FR.
 *
 *   elevenlabs  ElevenLabs, model eleven_multilingual_v2 (Arabic + French; its most
 *               natural non-v3 voice, ~1 credit per character). Free plan: email
 *               sign-up, no card, ~10 k credits/month — a week or two of daily
 *               briefings, then the phone's voice; Starter (~$5) gives 30 k. Audio must
 *               be credited (the in-app sources text does).
 *               ELEVENLABS_API_KEY, ELEVENLABS_VOICE_AR / ELEVENLABS_VOICE_FR (voice
 *               ids; default: one multilingual premade voice), ELEVENLABS_MODEL
 *               (eleven_flash_v2_5 halves the cost, sounds flatter), ELEVENLABS_ENDPOINT.
 *
 * Smooth reading (2026-11-21): the app sends a whole message (its sentences) as one
 * request, so inside a message there is no cut between clips — sentence-by-sentence
 * clips clicked at every join. ElevenLabs' /with-timestamps gives the time each
 * character is spoken; the server turns that into `marks` (when each sentence starts)
 * for highlighting and for starting mid-message. Azure has no timestamps here: marks
 * are estimated from the audio's length. The messages around it (`context`) go to
 * ElevenLabs as previous_text / next_text so the joins between messages flow too; the
 * cache id includes them.
 *
 *   TTS_DAILY_CHAR_BUDGET  default 15000 (azure) / 3000 (elevenlabs). It caps abuse; the
 *   old 300 ran out within one briefing and handed the rest to the robotic phone voice.
 */

export const TTS_LANGS = ['ar', 'fr'];
export const MAX_TTS_CHARS = 400; // one sentence
export const MAX_TTS_SENTENCES = 12;
export const MAX_TTS_TOTAL = 1500; // one message

const CACHE_MAX_BYTES = 48 * 1024 * 1024;

// ------------------------------------------------------------ providers

const escapeXml = (s) =>
  s.replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]);

const azure = {
  name: 'azure',
  configured: () => Boolean(process.env.AZURE_SPEECH_KEY && (process.env.AZURE_SPEECH_REGION || process.env.AZURE_TTS_ENDPOINT)),
  voice: (lang) => process.env[`AZURE_TTS_VOICE_${lang.toUpperCase()}`] || { ar: 'ar-TN-ReemNeural', fr: 'fr-FR-DeniseNeural' }[lang],
  defaultBudget: 15000,
  concurrency: 4,
  kbps: 48, // audio-24khz-48kbitrate-mono-mp3: duration ≈ bytes × 8 / 48 000
  async parse(res) {
    return { audio: Buffer.from(await res.arrayBuffer()), alignment: null };
  },
  request(lang, text) {
    // context is not used: Azure voices keep a steady prosody sentence to sentence
    const url =
      process.env.AZURE_TTS_ENDPOINT || `https://${process.env.AZURE_SPEECH_REGION}.tts.speech.microsoft.com/cognitiveservices/v1`;
    return fetch(url, {
      method: 'POST',
      headers: {
        'Ocp-Apim-Subscription-Key': process.env.AZURE_SPEECH_KEY,
        'Content-Type': 'application/ssml+xml',
        'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3',
        'User-Agent': 'agrismart-backend',
      },
      body: buildSsml(lang, text),
      signal: AbortSignal.timeout(15000),
    });
  },
};

// "Sarah", an ElevenLabs premade voice that speaks every multilingual language; set
// ELEVENLABS_VOICE_AR / _FR to native Arabic and French voices for a better accent.
const ELEVEN_DEFAULT_VOICE = 'EXAVITQu4vr4xnSDxMaL';

// Free ElevenLabs accounts may not use Voice Library voices through the API (402
// "paid_plan_required"). When that happens for a configured voice, that language
// switches to the premade default for the rest of the process; /api/tts/info shows it.
const refusedVoice = {};

const elevenlabs = {
  name: 'elevenlabs',
  configured: () => Boolean(process.env.ELEVENLABS_API_KEY),
  configuredVoice: (lang) => process.env[`ELEVENLABS_VOICE_${lang.toUpperCase()}`] || ELEVEN_DEFAULT_VOICE,
  voice(lang) {
    const v = this.configuredVoice(lang);
    return refusedVoice[lang] === v ? ELEVEN_DEFAULT_VOICE : v;
  },
  /** 402 for a non-default voice: fall back to the premade one. True if it switched. */
  refuseVoice(lang) {
    const v = this.voice(lang);
    if (v === ELEVEN_DEFAULT_VOICE) return false;
    refusedVoice[lang] = v;
    console.warn(`tts: ElevenLabs refused voice ${v} for "${lang}" (free plan: no library voices via API); using the premade default`);
    return true;
  },
  defaultBudget: 3000,
  concurrency: 2, // the free plan allows 2 requests at a time
  usesContext: true,
  model: () => process.env.ELEVENLABS_MODEL || 'eleven_multilingual_v2',
  request(lang, text, context = {}) {
    const base = process.env.ELEVENLABS_ENDPOINT || 'https://api.elevenlabs.io';
    // 44.1 kHz / 64 kbps: clean speech at ~8 KB a second (the old 22 kHz / 32 kbps
    // sounded like a telephone line)
    // /with-timestamps: the same audio, plus when each character is spoken
    const url = `${base}/v1/text-to-speech/${encodeURIComponent(this.voice(lang))}/with-timestamps?output_format=mp3_44100_64`;
    const model = this.model();
    const body = {
      text,
      model_id: model,
      // natural delivery: mid stability (expressive but steady), the voice's own
      // timbre, normal speed — slowing the voice itself made it drag; the app's
      // "slow" setting stretches playback instead
      voice_settings: { stability: 0.5, similarity_boost: 0.75, style: 0, use_speaker_boost: true, speed: 1 },
    };
    // Only Flash/Turbo v2.5 accept a forced language; other models reject the field.
    if (/(flash|turbo)_v2_5/.test(model)) body.language_code = lang;
    // The neighbouring sentences, so this one continues the flow instead of
    // restarting the intonation (ElevenLabs "request stitching").
    if (context.prev) body.previous_text = context.prev;
    if (context.next) body.next_text = context.next;
    return fetch(url, {
      method: 'POST',
      headers: {
        'xi-api-key': process.env.ELEVENLABS_API_KEY,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'User-Agent': 'agrismart-backend',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30000),
    });
  },
  kbps: 64,
  async parse(res) {
    const json = await res.json();
    return { audio: Buffer.from(json?.audio_base64 || '', 'base64'), alignment: json?.alignment || null };
  },
};

const PROVIDERS = { azure, elevenlabs };

/** The provider in use, or null when no key is set. */
export function ttsProvider() {
  const chosen = PROVIDERS[process.env.TTS_PROVIDER];
  if (chosen) return chosen.configured() ? chosen : null;
  return [azure, elevenlabs].find((p) => p.configured()) || null;
}

export const ttsConfigured = () => Boolean(ttsProvider());

/** What the server will use — safe to show (no keys): provider, model, voice per language. */
export function ttsInfo() {
  const p = ttsProvider();
  if (!p) return { provider: null, note: 'no TTS key set: the app reads with the phone voice' };
  const budget = Number.parseInt(process.env.TTS_DAILY_CHAR_BUDGET || '', 10) || p.defaultBudget;
  const today = new Date().toISOString().slice(0, 10);
  return {
    provider: p.name,
    model: p.name === 'elevenlabs' ? p.model() : 'azure-neural',
    voices: { ar: p.voice('ar'), fr: p.voice('fr') },
    ...(p.configuredVoice && ['ar', 'fr'].some((l) => p.voice(l) !== p.configuredVoice(l))
      ? {
          note: 'ElevenLabs refused a configured voice (free plan: no Voice Library voices via the API); using the premade default for that language',
          configuredVoices: { ar: p.configuredVoice('ar'), fr: p.configuredVoice('fr') },
        }
      : {}),
    // the language is not a setting: each sentence is sent with the app's language
    languages: { ar: 'Arabic (ar)', fr: 'French (fr)' },
    dailyBudget: budget,
    usedToday: budgetDay === today ? usedToday : 0,
  };
}

export function buildSsml(lang, text) {
  const locale = { ar: 'ar-TN', fr: 'fr-FR' }[lang];
  return (
    `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${locale}">` +
    `<voice name="${azure.voice(lang)}"><prosody rate="-8%">${escapeXml(text)}</prosody></voice></speak>`
  );
}

/** Neighbouring sentences for smooth reading: trimmed, ≤ 300 characters each. */
export function cleanContext(context = {}) {
  const one = (s) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, 300) : '');
  return { prev: one(context.prev), next: one(context.next) };
}

/**
 * When each sentence starts (seconds), for sentences joined by single spaces.
 * From the provider's character timings when it gives them, else by length.
 */
export function sentenceMarks(sentences, alignment, audioBytes, kbps) {
  const offsets = [];
  let o = 0;
  for (const s of sentences) {
    offsets.push(o);
    o += s.length + 1;
  }
  const starts = alignment?.character_start_times_seconds;
  let marks;
  if (Array.isArray(starts) && starts.length) {
    marks = offsets.map((off) => Number(starts[Math.min(off, starts.length - 1)]) || 0);
  } else {
    const duration = (audioBytes * 8) / (kbps * 1000);
    marks = offsets.map((off) => (duration * off) / Math.max(1, o - 1));
  }
  marks[0] = 0;
  for (let i = 1; i < marks.length; i += 1) marks[i] = Math.max(marks[i], marks[i - 1]);
  return marks.map((m) => Math.round(m * 1000) / 1000);
}

/** Stable id for (provider, voice, model, text, context) — the cache key and the audio URL. */
export function ttsId(lang, text, context = {}) {
  const p = ttsProvider();
  const voice = p ? `${p.name}:${p.voice(lang)}${p.model ? `:${p.model()}` : ''}` : 'none';
  const c = p?.usesContext ? cleanContext(context) : { prev: '', next: '' };
  return createHash('sha256').update(`${voice}\n${lang}\n${text}\n${c.prev}\n${c.next}`).digest('hex').slice(0, 32);
}

// ------------------------------------------------------------ cache (LRU by bytes)

const cache = new Map(); // id -> { audio: Buffer, marks: number[] }, insertion order = recency
let cacheBytes = 0;
const inflight = new Map(); // id -> Promise<{ audio, marks }>

function cachedEntry(id) {
  const e = cache.get(id);
  if (e) {
    cache.delete(id);
    cache.set(id, e);
  }
  return e || null;
}

export function cachedAudio(id) {
  return cachedEntry(id)?.audio || null;
}

function remember(id, entry) {
  cache.set(id, entry);
  cacheBytes += entry.audio.length;
  for (const [k, v] of cache) {
    if (cacheBytes <= CACHE_MAX_BYTES) break;
    cache.delete(k);
    cacheBytes -= v.audio.length;
  }
}

// ------------------------------------------------------------ daily budget

let budgetDay = '';
let usedToday = 0;

function spend(provider, chars) {
  const budget = Number.parseInt(process.env.TTS_DAILY_CHAR_BUDGET || '', 10) || provider.defaultBudget;
  const day = new Date().toISOString().slice(0, 10);
  if (day !== budgetDay) {
    budgetDay = day;
    usedToday = 0;
  }
  if (usedToday + chars > budget) return false;
  usedToday += chars;
  return true;
}

// ------------------------------------------------------------ concurrency

let running = 0;
const waiting = [];

async function withSlot(limit, fn) {
  while (running >= limit) await new Promise((r) => waiting.push(r));
  running += 1;
  try {
    return await fn();
  } finally {
    running -= 1;
    waiting.shift()?.();
  }
}

export class TtsError extends Error {
  constructor(code, status) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

/**
 * Upstream status → our code. Quota, rate and key problems (401/402/429) mean "use the
 * phone's voice for now" (503); anything else is a service fault (502).
 */
function upstreamError(status) {
  if (status === 401 || status === 402 || status === 429) return new TtsError('tts_budget', 503);
  return new TtsError('tts_failed', 502);
}

/**
 * Audio (mp3) for one message — its sentences read in one go — from cache, or
 * synthesised once and cached, with `marks` (when each sentence starts, seconds).
 * @param sentences  a string (one sentence) or an array of sentences
 * @param context    { prev, next } the text around it (smooth joins); optional
 */
export async function speech(lang, sentences, context = {}) {
  const list = (Array.isArray(sentences) ? sentences : [sentences]).map((s) => String(s).replace(/\s+/g, ' ').trim()).filter(Boolean);
  const text = list.join(' ');
  const ctx = cleanContext(context);
  const id = ttsId(lang, text, ctx);
  const hit = cachedEntry(id);
  if (hit) return { id, audio: hit.audio, marks: hit.marks, cached: true };
  if (inflight.has(id)) {
    const e = await inflight.get(id);
    return { id: e.id, audio: e.audio, marks: e.marks, cached: true };
  }
  const provider = ttsProvider();
  if (!provider) throw new TtsError('tts_unavailable', 503);
  if (!spend(provider, text.length)) throw new TtsError('tts_budget', 503);

  const job = withSlot(provider.concurrency, async () => {
    let res = await provider.request(lang, text, ctx);
    if (res.status === 402 && provider.refuseVoice?.(lang)) res = await provider.request(lang, text, ctx);
    if (!res.ok) throw upstreamError(res.status);
    let parsed;
    try {
      parsed = await provider.parse(res);
    } catch {
      throw new TtsError('tts_failed', 502);
    }
    if (!parsed.audio.length) throw new TtsError('tts_failed', 502);
    const marks = sentenceMarks(list, parsed.alignment, parsed.audio.length, provider.kbps);
    // the voice may have changed above: file the audio under the id of the voice used
    const finalId = ttsId(lang, text, ctx);
    remember(finalId, { audio: parsed.audio, marks });
    return { id: finalId, audio: parsed.audio, marks };
  });
  // Other requests for the same message wait on this. It must carry a handler: if
  // nobody else is waiting, an unhandled rejection here would crash the process.
  job.catch(() => {});
  inflight.set(id, job);
  try {
    const r = await job;
    return { id: r.id, audio: r.audio, marks: r.marks, cached: false };
  } finally {
    inflight.delete(id);
  }
}

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { sentences, speakable, pickVoice, voiceMissing, engineLanguage, estimateMinutes } from '../src/agri/speech.js';
import { agriStrings } from '../src/i18n/agri.js';

const fill = (s, p) => s.replace(/\{(\w+)\}/g, (m, k) => (p[k] != null ? String(p[k]) : m));

describe('sentences', () => {
  test('splits on terminators followed by space, keeps decimals and times whole', () => {
    assert.deepEqual(sentences('Irrigation : environ 1.6 mm/jour. Traitez 06:00–20:00 ! Ok?'), [
      'Irrigation : environ 1.6 mm/jour.',
      'Traitez 06:00–20:00 !',
      'Ok?',
    ]);
  });

  test('Arabic question mark and semicolon end a sentence', () => {
    assert.deepEqual(sentences('لاحظت أعراضاً؟ صوّرها؛ ثم انتظر.'), ['لاحظت أعراضاً؟', 'صوّرها؛', 'ثم انتظر.']);
  });

  test('newlines split, empty pieces vanish', () => {
    assert.deepEqual(sentences('Un\n\n  Deux.  '), ['Un', 'Deux.']);
  });

  test('long sentences are cut at commas under the limit', () => {
    const long = Array.from({ length: 12 }, (_, i) => `élément numéro ${i} de la liste`).join(', ') + '.';
    const parts = sentences(long, 80);
    assert.ok(parts.length > 1);
    for (const p of parts) assert.ok(p.length <= 80, p);
    assert.equal(parts.join(' ').replace(/\s+/g, ' '), long);
  });
});

describe('speakable — French', () => {
  test('units, decimals and time ranges become words', () => {
    assert.equal(speakable('Irrigation Agrumes : environ 1.6 mm/jour', 'fr'), 'Irrigation Agrumes : environ 1,6 millimètres par jour');
    assert.equal(speakable('Meilleur moment pour traiter : Demain 06:00–20:00', 'fr'), 'Meilleur moment pour traiter : Demain de 6 heures à 20 heures');
    assert.equal(speakable('Vent fort : 45 km/h', 'fr'), 'Vent fort : 45 kilomètres-heure');
    assert.equal(speakable('Humidité 93 %, 15°', 'fr'), 'Humidité 93 pour cent, 15 degrés');
  });

  test('short day names are said in full', () => {
    assert.equal(speakable('Meilleur moment pour traiter : jeu. 06:00–20:00', 'fr'), 'Meilleur moment pour traiter : jeudi de 6 heures à 20 heures');
    assert.equal(speakable('jeu.', 'fr'), 'jeudi');
  });

  test('the irrigation body reads cleanly', () => {
    const body = fill(agriStrings.fr['insight.irrigation.body'], { days: 7, total: '10.9' });
    const out = speakable(body, 'fr');
    assert.match(out, /10,9 litres par mètre carré/);
    assert.match(out, /1 millimètre égale 1 litre par mètre carré/);
    assert.doesNotMatch(out, /[()=/²°%]/);
  });
});

describe('speakable — Arabic', () => {
  test('units and times become Arabic words', () => {
    assert.equal(speakable('أفضل وقت للمداواة: غدًا 06:00–20:00', 'ar'), 'أفضل وقت للمداواة: غدًا من الساعة 6 إلى الساعة 20');
    assert.equal(speakable('رياح قوية: 45 كم/س', 'ar'), 'رياح قوية: 45 كيلومتر في الساعة');
    assert.equal(speakable('رطوبة 93%', 'ar'), 'رطوبة 93 بالمئة');
    assert.equal(speakable('موجة حر: 41°', 'ar'), 'موجة حر: 41 درجة');
  });

  test('number ranges are read as ranges', () => {
    assert.equal(speakable('ري عميق كل 2-3 أسابيع', 'ar'), 'ري عميق كل 2 إلى 3 أسابيع');
    assert.equal(speakable('tous les 2-3 semaines', 'fr'), 'tous les 2 à 3 semaines');
  });

  test('"مم" inside a word is not touched', () => {
    assert.equal(speakable('من الممكن 3 مم.', 'ar'), 'من الممكن 3 مليمتر.');
  });

  test('every insight in the copy reads without raw symbols', () => {
    const params = { hours: 12, temp: 14, needed: 10, value: 41, mm: 18, day: 'غدًا', start: '06:00', end: '20:00', crop: 'قوارص', daily: '1.6', days: 7, total: '10.9' };
    for (const [k, v] of Object.entries(agriStrings.ar)) {
      if (!k.startsWith('insight.')) continue;
      const out = speakable(fill(v, params), 'ar');
      assert.doesNotMatch(out, /[()=²°%—–]|كم\/س|لتر\/م/, `${k}: ${out}`);
    }
  });
});

describe('voices', () => {
  const android = [
    { identifier: 'ar-xa-x-arz-network', name: 'ar-xa-x-arz-network', language: 'ar-XA' },
    { identifier: 'ar-xa-x-arc-local', name: 'ar-xa-x-arc-local', language: 'ar-XA' },
    { identifier: 'fr-ca-x-cab-local', name: 'fr-ca-x-cab-local', language: 'fr-CA' },
    { identifier: 'fr-fr-x-frc-local', name: 'fr-fr-x-frc-local', language: 'fr-FR' },
    { identifier: 'en-us-x-sfg-local', name: 'en-us-x-sfg-local', language: 'en-US' },
  ];

  test('prefers on-device voices in the right language and region', () => {
    assert.equal(pickVoice(android, 'ar').identifier, 'ar-xa-x-arc-local');
    assert.equal(pickVoice(android, 'fr').identifier, 'fr-fr-x-frc-local');
  });

  test('avoids eSpeak on web', () => {
    const web = [
      { identifier: 'espeak fr', name: 'eSpeak French', language: 'fr-FR', localService: true },
      { identifier: 'Google français', name: 'Google français', language: 'fr-FR', localService: false },
    ];
    assert.equal(pickVoice(web, 'fr').identifier, 'Google français');
  });

  test('reports a missing language only when the list is known', () => {
    const englishOnly = [{ identifier: 'en', name: 'en', language: 'en-US' }];
    assert.equal(voiceMissing(englishOnly, 'fr'), true);
    assert.equal(voiceMissing(android, 'fr'), false);
    assert.equal(voiceMissing([], 'fr'), false);
    assert.equal(voiceMissing(null, 'ar'), false);
  });

  test('Android gets bare language codes (the French voice-over bug)', () => {
    assert.equal(engineLanguage('fr', 'android'), 'fr');
    assert.equal(engineLanguage('ar', 'android'), 'ar');
    assert.equal(engineLanguage('fr', 'ios'), 'fr-FR');
    assert.equal(engineLanguage('ar', 'web'), 'ar-SA');
  });

  test('duration estimate never says zero', () => {
    assert.equal(estimateMinutes(['court']), 1);
    assert.equal(estimateMinutes(['x'.repeat(14 * 60 * 3)]), 3);
  });
});

test('parentheses before a colon or at the end leave no stray comma', () => {
  assert.equal(speakable('En sec (pluvial): Pluie uniquement', 'fr'), 'En sec, pluvial: Pluie uniquement');
  assert.equal(speakable('Blé (dur)', 'fr'), 'Blé, dur');
  assert.equal(speakable('بعلي (على المطر): فقط', 'ar'), 'بعلي، على المطر: فقط');
});

describe('speakable — signed satellite numbers', () => {
  test('drops the bidi isolate and says the sign as a word', () => {
    assert.equal(speakable('توّا ⁦−0.065⁩ · الفرق ⁦+0.032⁩', 'ar'), 'توّا ناقص 0.065، الفرق زايد 0.032');
    assert.equal(speakable('Maintenant −0,065 · écart +0,032', 'fr'), 'Maintenant moins 0,065, écart plus 0,032');
  });
});

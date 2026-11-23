import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { interpretPrediction, cropCoverage } from '../src/agri/diagnosis.js';
import { CROPS, DISEASE_NAMES, cropForClass, detectableDiseases, diseaseName } from '../src/agri/crops.js';
import { GOVERNORATES, nearestGovernorate } from '../src/agri/governorates.js';

const pred = (class_name, confidence, is_healthy = false) => ({ class_name, confidence, is_healthy });

describe('interpretPrediction', () => {
  test('high confidence, clear winner, matching crop, field-validated model: likely', () => {
    const r = interpretPrediction({
      prediction: pred('olive___peacock_spot', 0.95),
      topPredictions: [pred('olive___peacock_spot', 0.95), pred('olive___Healthy', 0.03)],
      selectedCrop: 'olive',
      checks: { field_validated: true },
    });
    assert.equal(r.kind, 'likely');
    assert.equal(r.showCare, true);
    assert.equal(r.ambiguous, false);
  });

  test('0.70–0.90 confidence is only "possible"', () => {
    const r = interpretPrediction({ prediction: pred('Tomato___Late_blight', 0.78), selectedCrop: 'tomato' });
    assert.equal(r.band, 'possible');
    assert.equal(r.kind, 'possible');
  });

  test('a close runner-up downgrades even a high score to possible', () => {
    const r = interpretPrediction({
      prediction: pred('Tomato___Early_blight', 0.91),
      topPredictions: [pred('Tomato___Early_blight', 0.91), pred('Tomato___Target_Spot', 0.75)],
      selectedCrop: 'tomato',
    });
    assert.equal(r.ambiguous, true);
    assert.equal(r.kind, 'possible');
    assert.equal(r.alternatives[0].className, 'Tomato___Target_Spot');
  });

  test('HLB is always intercepted, whatever the confidence', () => {
    const r = interpretPrediction({ prediction: pred('Orange___Haunglongbing_(Citrus_greening)', 0.99), selectedCrop: 'citrus' });
    assert.equal(r.kind, 'hlbGuard');
    assert.equal(r.showCare, false);
  });

  test('model sees a different crop than the farmer photographed: mismatch, no care advice', () => {
    const r = interpretPrediction({ prediction: pred('Grape___Black_rot', 0.93), selectedCrop: 'olive' });
    assert.equal(r.kind, 'cropMismatch');
    assert.equal(r.predictedCrop, 'grape');
    assert.equal(r.showCare, false);
  });

  test('healthy class never becomes "your plant is healthy"', () => {
    const r = interpretPrediction({ prediction: pred('olive___Healthy', 0.97, true), selectedCrop: 'olive' });
    assert.equal(r.kind, 'noDiseaseSeen');
    assert.equal(r.showCare, false);
  });

  test('skipped leaf validation is surfaced', () => {
    const r = interpretPrediction({
      prediction: pred('olive___peacock_spot', 0.95),
      checks: { leaf_validation: 'skipped' },
    });
    assert.equal(r.validationSkipped, true);
  });

  test('no selected crop: no mismatch check, still interpreted', () => {
    const r = interpretPrediction({ prediction: pred('Potato___Late_blight', 0.95), checks: { field_validated: true } });
    assert.equal(r.kind, 'likely');
  });

  test('a model not validated on field photos is never "likely", however confident', () => {
    for (const checks of [null, { field_validated: false }, { leaf_validation: 'passed' }]) {
      const r = interpretPrediction({ prediction: pred('olive___peacock_spot', 0.99), selectedCrop: 'olive', checks });
      assert.equal(r.kind, 'possible');
      assert.equal(r.showCare, true);
    }
  });
});

describe('crop coverage', () => {
  test('model crops are analysed by the model (and Pl@ntNet); the others online by Pl@ntNet only', () => {
    assert.deepEqual(cropCoverage('olive'), { level: 'full', canAnalyse: true });
    assert.deepEqual(cropCoverage('pepper'), { level: 'partial', canAnalyse: true });
    // our model has no (or, for citrus, no usable) classes: Pl@ntNet answers online
    for (const c of ['date_palm', 'wheat', 'almond', 'citrus']) assert.deepEqual(cropCoverage(c), { level: 'online', canAnalyse: true }, c);
    assert.equal(cropCoverage('banana').canAnalyse, false, 'unknown crops are never offered');
  });

  test('olive model detects exactly peacock spot and olive bud mite', () => {
    assert.deepEqual(detectableDiseases('olive').sort(), ['olive___aculus_olearius', 'olive___peacock_spot']);
  });

  test('cropForClass maps model prefixes', () => {
    assert.equal(cropForClass('Tomato___Late_blight'), 'tomato');
    assert.equal(cropForClass('olive___Healthy'), 'olive');
    assert.equal(cropForClass('Orange___Haunglongbing_(Citrus_greening)'), 'citrus');
    assert.equal(cropForClass('Banana___x'), null);
  });
});

describe('data integrity against the shipped model', () => {
  const classes = JSON.parse(readFileSync(new URL('../ml/models/class_names.json', import.meta.url), 'utf8'));
  const diseases = JSON.parse(readFileSync(new URL('../src/data/diseases.json', import.meta.url), 'utf8'));

  test('every model class has an Arabic and a French name', () => {
    for (const cls of classes) {
      assert.ok(DISEASE_NAMES[cls], `missing names for ${cls}`);
      assert.ok(DISEASE_NAMES[cls].ar && DISEASE_NAMES[cls].fr, `incomplete names for ${cls}`);
    }
    assert.equal(Object.keys(DISEASE_NAMES).length, classes.length, 'no names for classes the model lacks');
  });

  test('every model class maps to a crop in the catalogue', () => {
    for (const cls of classes) assert.ok(cropForClass(cls), `no crop for ${cls}`);
  });

  test('every model class has a disease-info entry (via the lookup\'s ___ -> __ normalisation)', () => {
    // diseases.json writes model_class_name with "__"; src/utils/diseaseLookup.js
    // normalises the model's "___" to "__" before matching. Mirror that here.
    const norm = (s) => s.replace(/___/g, '__');
    const covered = new Set(diseases.map((d) => norm(d.model_class_name)));
    for (const cls of classes) assert.ok(covered.has(norm(cls)), `diseases.json lacks ${cls}`);
  });

  test('diseaseName never leaks a raw English label for known classes', () => {
    assert.equal(diseaseName('Tomato___Late_blight', 'ar'), 'اللفحة المتأخرة (الميلديو)');
    assert.equal(diseaseName('olive___peacock_spot', 'fr'), 'Œil de paon');
  });

  test('crop catalogue Kc values are in the FAO-56 range', () => {
    for (const [id, c] of Object.entries(CROPS)) assert.ok(c.kc >= 0.3 && c.kc <= 1.25, `${id} kc ${c.kc}`);
  });
});

describe('governorates', () => {
  test('all 24, unique ids, inside Tunisia', () => {
    assert.equal(GOVERNORATES.length, 24);
    assert.equal(new Set(GOVERNORATES.map((g) => g.id)).size, 24);
    for (const g of GOVERNORATES) {
      assert.ok(g.lat > 30 && g.lat < 37.6 && g.lon > 7.5 && g.lon < 11.7, g.id);
      assert.ok(g.ar && g.fr);
    }
  });

  test('nearestGovernorate snaps a GPS point to its seat', () => {
    assert.equal(nearestGovernorate(34.7, 10.7).id, 'sfax');
    assert.equal(nearestGovernorate(33.9, 8.2).id, 'tozeur');
    assert.equal(nearestGovernorate(36.46, 10.7).id, 'nabeul');
  });
});

describe('app ↔ ML service crop map', () => {
  test('every app crop with a model prefix is known to the ML service, with the same prefix', () => {
    const py = readFileSync(new URL('../ml/scripts/crop_map.py', import.meta.url), 'utf8');
    const block = py.split('CROP_PREFIX = {')[1].split('}')[0];
    const ml = Object.fromEntries([...block.matchAll(/"(\w+)":\s*"(\w+)"/g)].map((m) => [m[1], m[2]]));
    for (const [id, c] of Object.entries(CROPS)) {
      if (!c.model?.prefix) continue;
      assert.equal(ml[id], c.model.prefix, `crop "${id}" must map to "${c.model.prefix}" in ml/scripts/crop_map.py`);
    }
  });
});

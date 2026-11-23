import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { CATALOG_CROPS, DISEASE_CATALOG, parsePlantnetClass } from '../src/data/diseaseCatalog.js';
import * as server from '../backend/src/data/diseaseCatalog.js';
import { CROP_IDS, diseaseName, plantnetDiseases } from '../src/agri/crops.js';
import { interpretPrediction } from '../src/agri/diagnosis.js';
import { toSyncPayload } from '../src/agri/notebook.js';

describe('Tunisian disease catalog (Pl@ntNet answers beyond our model)', () => {
  test('the app and the server list exactly the same diseases, kinds and crops', () => {
    assert.deepEqual(Object.keys(DISEASE_CATALOG).sort(), Object.keys(server.DISEASE_CATALOG).sort());
    for (const [id, e] of Object.entries(server.DISEASE_CATALOG)) {
      assert.equal(DISEASE_CATALOG[id].kind, e.kind, id);
      for (const crop of e.crops) assert.ok(CATALOG_CROPS[crop]?.includes(id), `${id} missing for ${crop} in the app`);
    }
    for (const [crop, ids] of Object.entries(CATALOG_CROPS)) {
      for (const id of ids) assert.ok(server.DISEASE_CATALOG[id].crops.includes(crop), `${id} listed for ${crop} only in the app`);
    }
  });

  test('every crop of the app is known to the server, and every crop has something Pl@ntNet can name', () => {
    assert.deepEqual([...server.APP_CROPS].sort(), [...CROP_IDS].sort());
    for (const c of CROP_IDS) assert.ok(plantnetDiseases(c, 'ar').length > 0, c);
  });

  test('every entry has an Arabic and a French name, and a kind the app has advice for', () => {
    for (const [id, e] of Object.entries(DISEASE_CATALOG)) {
      assert.match(e.ar, /[؀-ۿ]/, `${id}: Arabic name`);
      assert.ok(e.fr.length > 2, `${id}: French name`);
      assert.ok(['fungus', 'bacterium', 'insect', 'mite', 'virus', 'quarantine'].includes(e.kind), `${id}: kind ${e.kind}`);
    }
  });

  test('Pl@ntNet classes are named for the farmer, never shown raw', () => {
    assert.equal(diseaseName('PN:yellow_rust', 'ar'), 'الصدأ الأصفر');
    assert.equal(diseaseName('PN:bayoud', 'fr'), 'Bayoud');
    assert.equal(diseaseName('PN:other:ZZZZZZ', 'fr', 'Organisme - Maladie rare'), 'Organisme - Maladie rare');
    assert.deepEqual(parsePlantnetClass('PN:other:ABCDEF'), { other: 'ABCDEF' });
    assert.deepEqual(parsePlantnetClass('PN:tristeza'), { id: 'tristeza' });
    assert.equal(parsePlantnetClass('Tomato___Late_blight'), null);
  });

  test('a Pl@ntNet answer is a "possible" finding on the chosen crop, never a crop mismatch', () => {
    const i = interpretPrediction({
      prediction: { class_name: 'PN:red_palm_weevil', confidence: 0.4, is_healthy: false },
      topPredictions: [{ class_name: 'PN:red_palm_weevil', confidence: 0.4 }, { class_name: 'PN:bayoud', confidence: 0.12 }],
      selectedCrop: 'date_palm',
      checks: { field_validated: false },
    });
    assert.equal(i.kind, 'possible');
    assert.equal(i.showCare, true);
    assert.equal(i.predictedCrop, null);
  });

  test('a shared photo’s secret token never leaves the phone with the notebook backup', () => {
    const p = toSyncPayload({ id: 'diag-abc12345', crop: 'tomato', training: { id: 'a'.repeat(32), token: 'b'.repeat(48) }, mlPrediction: {} });
    assert.equal(p.diagnosis.training, undefined);
    assert.doesNotMatch(JSON.stringify(p), /bbbbbbbb/);
  });

  test('every kind in the catalog has advice text in both languages', async () => {
    const { agriStrings } = await import('../src/i18n/agri.js');
    for (const kind of new Set(Object.values(DISEASE_CATALOG).map((e) => e.kind))) {
      assert.ok(agriStrings.ar[`advice.${kind}`] && agriStrings.fr[`advice.${kind}`], `advice.${kind}`);
    }
  });
});

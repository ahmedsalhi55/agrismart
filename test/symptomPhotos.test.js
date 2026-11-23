import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

// symptomPhotos.js uses require() for bundled images, which Node can't load: read it as text.
const root = path.resolve(import.meta.dirname, '..');
const src = readFileSync(path.join(root, 'src/theme/symptomPhotos.js'), 'utf8');
const entries = [...src.matchAll(/^[ \t]+'?([^':\n]+?)'?: \{ source: require\('\.\.\/\.\.\/(assets\/photos\/symptoms\/[^']+)'\), credit: '(\w+)'/gm)].map(
  ([, cls, file, credit]) => ({ cls, file, credit })
);
const classes = JSON.parse(readFileSync(path.join(root, 'ml/models/class_names.json'), 'utf8'));
const credits = readFileSync(path.join(root, 'assets/photos/CREDITS.md'), 'utf8');

// Diseases deliberately without a reference photo, each with its reason in symptomPhotos.js.
const WITHOUT_PHOTO = ['Orange___Haunglongbing_(Citrus_greening)', 'Tomato___Target_Spot', 'olive___aculus_olearius'];

test('every reference photo is a real model class, a bundled file, small and credited', () => {
  assert.ok(entries.length >= 19);
  for (const e of entries) {
    assert.ok(classes.includes(e.cls), `unknown class ${e.cls}`);
    const file = path.join(root, e.file);
    assert.ok(existsSync(file), `missing ${e.file}`);
    assert.ok(statSync(file).size < 100 * 1024, `${e.file} is too large for the APK`);
    assert.ok(['plantvillage', 'commons'].includes(e.credit), `${e.cls}: unknown credit ${e.credit}`);
  }
  assert.match(credits, /PlantVillage/);
  assert.match(credits, /olive-peacock-spot\.jpg/);
});

test('every disease the app gives advice for has a photo, except the documented gaps', () => {
  const diseases = classes.filter((c) => !/healthy/i.test(c));
  const have = new Set(entries.map((e) => e.cls));
  const missing = diseases.filter((c) => !have.has(c));
  assert.deepEqual(missing.sort(), [...WITHOUT_PHOTO].sort());
});

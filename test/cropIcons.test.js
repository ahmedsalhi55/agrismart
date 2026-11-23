import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { CROP_IDS } from '../src/agri/crops.js';

// cropIcons.js uses require() for bundled images, which Node can't load: read it as text.
const root = path.resolve(import.meta.dirname, '..');
const src = readFileSync(path.join(root, 'src/theme/cropIcons.js'), 'utf8');
const map = Object.fromEntries([...src.matchAll(/^\s+([a-z_]+): require\('\.\.\/\.\.\/(assets\/crops\/[a-z_]+\.png)'\),/gm)].map((m) => [m[1], m[2]]));

test('every crop has its own pictogram, a small PNG, credited', () => {
  assert.deepEqual(Object.keys(map).sort(), [...CROP_IDS].sort());
  assert.equal(new Set(Object.values(map)).size, CROP_IDS.length, 'no two crops share a picture');
  for (const [crop, file] of Object.entries(map)) {
    const full = path.join(root, file);
    assert.ok(existsSync(full), `${crop}: ${file}`);
    const head = readFileSync(full).subarray(0, 8);
    assert.ok(head.equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), `${crop}: PNG`);
    assert.ok(statSync(full).size < 8 * 1024, `${crop}: small`);
  }
  assert.match(readFileSync(path.join(root, 'assets/photos/CREDITS.md'), 'utf8'), /Twemoji/);
});

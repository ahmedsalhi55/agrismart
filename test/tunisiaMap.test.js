import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TUNISIA_BOUNDS as B, TUNISIA_RINGS } from '../src/data/tunisiaOutline.js';
import { GOVERNORATES } from '../src/agri/governorates.js';

const inside = ([lon, lat]) => lon >= B.lonMin && lon <= B.lonMax && lat >= B.latMin && lat <= B.latMax;

/** Ray casting: is the point inside the ring? */
function inRing([x, y], ring) {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

test('the outline is Tunisia: mainland + Djerba + Kerkennah, inside its bounds', () => {
  assert.equal(TUNISIA_RINGS.length, 3);
  assert.ok(TUNISIA_RINGS[0].length > 60, 'mainland keeps its shape');
  for (const r of TUNISIA_RINGS) for (const p of r) assert.ok(inside(p), `point ${p} outside bounds`);
});

/** Distance in degrees from a point to the outline. */
function toCoast(p) {
  let d = Infinity;
  for (const r of TUNISIA_RINGS) {
    for (let i = 0; i < r.length; i += 1) {
      const a = r[i];
      const b = r[(i + 1) % r.length];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
      d = Math.min(d, Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy));
    }
  }
  return d;
}

test('every governorate seat is on the land, or on the coastline (≤ 0.05°, ~1 px on screen)', () => {
  for (const g of GOVERNORATES) {
    const p = [g.lon, g.lat];
    const ok = TUNISIA_RINGS.some((r) => inRing(p, r)) || toCoast(p) <= 0.05;
    assert.ok(ok, `${g.fr} is off the map (${toCoast(p).toFixed(3)}° from the coast)`);
  }
});

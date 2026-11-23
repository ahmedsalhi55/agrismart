import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GOVERNORATES, distanceKm, locateGovernorate } from '../src/agri/governorates.js';

test('every governorate seat locates to itself and counts as in Tunisia', () => {
  for (const g of GOVERNORATES) {
    const r = locateGovernorate(g.lat, g.lon);
    assert.equal(r.governorate.id, g.id);
    assert.ok(r.inTunisia, g.id);
  }
});

test('real farm points find the right governorate', () => {
  assert.equal(locateGovernorate(36.43, 10.68).governorate.id, 'nabeul'); // Cap Bon groves
  assert.equal(locateGovernorate(33.92, 8.13).governorate.id, 'tozeur'); // oasis
  assert.equal(locateGovernorate(33.8, 10.85).inTunisia, true); // Djerba
  assert.equal(locateGovernorate(30.6, 9.5).inTunisia, true); // deep south, far from any seat
});

test('a phone abroad is not snapped to a Tunisian governorate', () => {
  assert.equal(locateGovernorate(48.85, 2.35).inTunisia, false); // Paris
  assert.equal(locateGovernorate(36.75, 3.06).inTunisia, false); // Algiers
  assert.equal(locateGovernorate(32.9, 13.18).inTunisia, false); // Tripoli
  assert.equal(locateGovernorate(0, 0).inTunisia, false); // a null-island fix
});

test('distance is in kilometres', () => {
  assert.ok(Math.abs(distanceKm(36.8, 10.18, 34.74, 10.76) - 234) < 10); // Tunis–Sfax
});

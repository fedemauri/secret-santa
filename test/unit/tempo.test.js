import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adesso, giornoRoma, giorniIndizi, sbloccato } from '../../src/tempo.js';

test('giornoRoma: il giorno a Roma, non in UTC (inverno e estate)', () => {
  assert.equal(giornoRoma(new Date('2026-12-10T22:59:00Z')), '2026-12-10');
  assert.equal(giornoRoma(new Date('2026-12-10T23:00:00Z')), '2026-12-11');
  assert.equal(giornoRoma(new Date('2026-07-01T21:59:00Z')), '2026-07-01');
  assert.equal(giornoRoma(new Date('2026-07-01T22:00:00Z')), '2026-07-02');
});

const req = (ora) => new Request('http://x/', { headers: ora ? { 'X-Ora-Finta': ora } : {} });
const vicino = (d) => Math.abs(d.getTime() - Date.now()) < 5000;

test('adesso: X-Ora-Finta solo con CONSENTI_ORA_FINTA = "1" e una data valida', () => {
  const finta = '2026-12-12T08:00:00Z';
  assert.equal(adesso(req(finta), { CONSENTI_ORA_FINTA: '1' }).toISOString(), '2026-12-12T08:00:00.000Z');
  assert.ok(vicino(adesso(req(finta), {})));
  assert.ok(vicino(adesso(req(finta), { CONSENTI_ORA_FINTA: 'true' })));
  assert.ok(vicino(adesso(req('domani'), { CONSENTI_ORA_FINTA: '1' })));
  assert.ok(vicino(adesso(req(), { CONSENTI_ORA_FINTA: '1' })));
});

test('sbloccato: dalle 09:00 di Roma del giorno (08:00Z in inverno, 07:00Z in estate)', () => {
  assert.equal(sbloccato('2026-12-12', new Date('2026-12-12T07:59:00Z')), false);
  assert.equal(sbloccato('2026-12-12', new Date('2026-12-12T08:00:00Z')), true);
  assert.equal(sbloccato('2026-12-12', new Date('2026-12-11T20:00:00Z')), false);
  assert.equal(sbloccato('2026-12-12', new Date('2026-12-13T00:30:00Z')), true);
  assert.equal(sbloccato('2026-07-01', new Date('2026-07-01T06:59:00Z')), false);
  assert.equal(sbloccato('2026-07-01', new Date('2026-07-01T07:00:00Z')), true);
});

test('giorniIndizi: dal giorno dopo l\'estrazione al 21/12 compreso', () => {
  const g = giorniIndizi('2026-12-10');
  assert.equal(g.length, 11);
  assert.deepEqual([g[0], g.at(-1)], ['2026-12-11', '2026-12-21']);
  assert.deepEqual(giorniIndizi('2026-12-21'), []);
  assert.deepEqual(giorniIndizi('2026-12-28'), []);
  assert.deepEqual(giorniIndizi('2026-12-30').length, 0);
  assert.equal(giorniIndizi('2026-11-29')[1], '2026-12-01'); // a cavallo del mese
});

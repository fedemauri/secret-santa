import { test } from 'node:test';
import assert from 'node:assert/strict';

const BASE = process.env.BASE;

test('home: 200 HTML con titolo', async () => {
  const r = await fetch(BASE + '/');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /text\/html/);
  assert.match(await r.text(), /Secret Santa/);
});

test('pagina sconosciuta: 404 HTML (home) con intestazioni di riservatezza', async () => {
  const r = await fetch(BASE + '/nulla');
  assert.equal(r.status, 404);
  assert.match(r.headers.get('content-type'), /text\/html/);
  assert.equal(r.headers.get('referrer-policy'), 'no-referrer');
  assert.match(r.headers.get('x-robots-tag'), /noindex/);
});

test('pagina del gruppo col codice giusto', async () => {
  const r = await fetch(BASE + '/gruppo-prova');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /text\/html/);
});

test('codice del gruppo sbagliato: 404 con la home', async () => {
  const r = await fetch(BASE + '/gruppo-sbagliato');
  assert.equal(r.status, 404);
  assert.match(r.headers.get('content-type'), /text\/html/);
});

test('API sconosciuta: 404 JSON senza cache', async () => {
  const r = await fetch(BASE + '/api/nulla');
  assert.equal(r.status, 404);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.ok((await r.json()).errore);
});

test('le guide hanno il loro titolo, non la pagina base', async () => {
  assert.match(await (await fetch(BASE + '/guida')).text(), /<title>Come si gioca/);
  assert.match(await (await fetch(BASE + '/admin/qualcosa/guida')).text(), /<title>Guida per chi organizza/);
});

test('pagine e file statici della fase 1', async () => {
  for (const [percorso, tipo] of [['/p/qualcosa', /text\/html/], ['/admin/qualcosa', /text\/html/],
    ['/stile.css', /text\/css/], ['/comune.js', /javascript/], ['/gruppo.js', /javascript/],
    ['/persona.js', /javascript/], ['/admin.js', /javascript/],
    ['/guida', /text\/html/], ['/admin/qualcosa/guida', /text\/html/], ['/guida.js', /javascript/]]) {
    const r = await fetch(BASE + percorso);
    assert.equal(r.status, 200, percorso);
    assert.match(r.headers.get('content-type'), tipo, percorso);
  }
});

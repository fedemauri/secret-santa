CREATE TABLE impostazioni (chiave TEXT PRIMARY KEY, valore TEXT NOT NULL);
-- chiavi: fase ('iscrizioni'|'gioco'|'ipotesi_chiuse'|'rivelazione'|'finito'), iscrizioni_aperte ('1'|'0'),
-- regole (JSON {budget, quando, dove, testo}), data_estrazione ('YYYY-MM-DD'), rivelazione (JSON {ordine:[id], indice})
CREATE TABLE persone (id INTEGER PRIMARY KEY, nome TEXT NOT NULL, nome_norm TEXT NOT NULL UNIQUE,
  token_hash TEXT NOT NULL UNIQUE, creata TEXT NOT NULL, avviso TEXT,
  letto_da_babbo INTEGER NOT NULL DEFAULT 0, letto_da_dest INTEGER NOT NULL DEFAULT 0);
CREATE TABLE esclusioni (a INTEGER NOT NULL, b INTEGER NOT NULL, PRIMARY KEY (a, b), CHECK (a < b));
CREATE TABLE abbinamenti (babbo INTEGER PRIMARY KEY, destinatario INTEGER NOT NULL UNIQUE, elfo TEXT NOT NULL UNIQUE);
CREATE TABLE desideri (id INTEGER PRIMARY KEY, persona INTEGER NOT NULL, testo TEXT NOT NULL, link TEXT,
  preso INTEGER NOT NULL DEFAULT 0);
CREATE TABLE messaggi (id INTEGER PRIMARY KEY, babbo INTEGER NOT NULL, destinatario INTEGER NOT NULL,
  da_babbo INTEGER NOT NULL, testo TEXT NOT NULL, creato TEXT NOT NULL);
CREATE TABLE indizi (babbo INTEGER NOT NULL, destinatario INTEGER NOT NULL, giorno TEXT NOT NULL, testo TEXT NOT NULL,
  PRIMARY KEY (babbo, giorno));
CREATE TABLE ipotesi (persona INTEGER PRIMARY KEY, sospetto INTEGER NOT NULL);
INSERT INTO impostazioni VALUES ('fase','iscrizioni'),('iscrizioni_aperte','1'),
  ('regole','{"budget":"","quando":"2026-12-22T20:30","dove":"","testo":""}');

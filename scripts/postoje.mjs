#!/usr/bin/env node
// Přenese postoje a priority týmu z publikované Google tabulky (CSV) do data/postoje.json.
// Použití: node scripts/postoje.mjs
import { readFileSync, writeFileSync } from 'node:fs';

const FILE = new URL('../data/postoje.json', import.meta.url);
const POSTOJE = ['podporujeme', 'neutrální', 'jsme proti', 'připomínkujeme'];
const PRIORITY = ['vysoká', 'střední', 'nízká'];

function parseCsv(text) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
const norm = (s) => (s || '').trim().toLowerCase();

const data = JSON.parse(readFileSync(FILE, 'utf8'));
if (!data.csv_url) { console.error('csv_url v data/postoje.json je prázdné'); process.exit(1); }
const r = await fetch(data.csv_url);
if (!r.ok) { console.error('CSV nelze stáhnout: ' + r.status); process.exit(1); }
const [head, ...rows] = parseCsv(await r.text());
const col = (prefix) => head.findIndex((h) => norm(h).startsWith(norm(prefix)));
const iId = col('ID'), iPostoj = col('Postoj LOCIKY'), iPrio = col('Priorita');
if (iId < 0 || iPostoj < 0 || iPrio < 0) { console.error('Chybí sloupec ID / Postoj LOCIKY / Priorita'); process.exit(1); }

const postoje = {}; const varovani = [];
for (const row of rows) {
  const id = (row[iId] || '').trim();
  if (!id) continue;
  const p = norm(row[iPostoj]), pr = norm(row[iPrio]);
  const z = {};
  if (p) { if (POSTOJE.includes(p)) z.postoj = p; else varovani.push(`${id}: neznámý postoj „${row[iPostoj]}“`); }
  if (pr) { if (PRIORITY.includes(pr)) z.priorita = pr; else varovani.push(`${id}: neznámá priorita „${row[iPrio]}“`); }
  if (Object.keys(z).length) postoje[id] = z;
}
data.postoje = postoje;
data.aktualizovano = new Date().toISOString().slice(0, 10);
writeFileSync(FILE, JSON.stringify(data, null, 2) + '\n');
console.log(JSON.stringify({ prevzato: Object.keys(postoje).length, varovani }, null, 1));

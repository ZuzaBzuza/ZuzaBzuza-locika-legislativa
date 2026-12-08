#!/usr/bin/env node
// Pomocný skript pro týdenní aktualizaci: stáhne seznam sněmovních tisků,
// najde kandidáty podle klíčových slov a u sledovaných tisků zjistí aktuální fázi
// a pozměňovací návrhy. Bez závislostí (Node 18+).
//
// Použití:
//   node scripts/psp.mjs scan            -> JSON: nové relevantní tisky, které ještě nejsou v data/navrhy.json
//   node scripts/psp.mjs status 115 342  -> JSON: fáze, PID, PN pro dané tisky
//   node scripts/psp.mjs tracked         -> JSON: status všech tisků z data/navrhy.json
//   node scripts/psp.mjs text 115 [0]    -> vypíše prostý text tisku (docx) na stdout
//   node scripts/psp.mjs pn <idd>        -> vypíše prostý text pozměňovacího návrhu (docx)

import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const OBDOBI = 10;
const BASE = 'https://www.psp.cz/sqw/';

const KLICOVA_SLOVA = /trestní zákoník|40\/2009|trestní řád|141\/1961|obětech trestných|45\/2013|sociálně-právní ochran|359\/1999|občanský zákoník|89\/2012|zvláštních řízeních soudních|292\/2013|rejstřík|269\/1994|sociálních službách|108\/2006|o Policii|273\/2008|soudnictví ve věcech mládeže|218\/2003|školsk|561\/2004|ohrožen|dět|násil|rodin|mládež|opatrovn|osvojení|pěstoun|výživ/i;

async function get(url, binary = false) {
  const r = await fetch(url, { headers: { 'Accept-Language': 'cs' } });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  const buf = Buffer.from(await r.arrayBuffer());
  return binary ? buf : new TextDecoder('windows-1250').decode(buf);
}
const strip = (s) => s.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&[a-z]+;/g, '').replace(/\s+/g, ' ').trim();

export async function listTisky() {
  const t = await get(`${BASE}tisky.sqw?str=1&O=${OBDOBI}&PT=D&N=1&F=H&RA=2000`);
  return t.split(/<TR/i).slice(1).map((p) => {
    const m = p.match(/T=(\d+) title[^>]*>\d+<\/A>\/(\d+)/);
    if (!m) return null;
    const cells = [...p.matchAll(/<TD[^>]*>([\s\S]*?)(?=<TD|$)/gi)].map((c) => strip(c[1]));
    return { ct: m[1], sub: +m[2], nazev: cells[1], typ: cells[2] };
  }).filter(Boolean);
}

export async function status(ct) {
  const t = await get(`${BASE}historie.sqw?o=${OBDOBI}&T=${ct}`);
  const s = strip(t);
  const a = s.indexOf('Stav projednávání');
  const cut = [s.indexOf('Písemné pozměňovací'), s.indexOf('Navržené změny předpisů'), s.indexOf('Hlavní menu')].filter((x) => x > a);
  const body = s.slice(a, Math.min(...cut, s.length));
  let faze = 'čeká na 1. čtení';
  if (/vzat zpět|zamítnut/.test(body)) faze = 'zamítnuto / vzato zpět';
  else if (/Zákon vyhlášen/.test(body)) faze = 'vyhlášeno – čeká na účinnost';
  else if (/Prezident zákon podepsal|doručen prezidentovi/.test(body)) faze = 'prezident';
  else if (/návrh zákona Senátu|Zákon doručen Senátu/.test(body)) faze = 'Senát';
  else if (/3\. Čtení proběhlo[^.]*\. Návrh zákona schválen|Návrh zákona schválen/.test(body)) faze = 'schváleno Sněmovnou';
  else if (/Podané pozměňovací návrhy zpracovány|2\. Čtení/.test(body)) faze = '3. čtení';
  else if (/přikázán k projednání výborům/.test(body)) faze = 'výbory (po 1. čtení)';
  else if (/Organizační výbor|Předseda sněmovny projednání/.test(body)) faze = 'čeká na 1. čtení';
  else if (/zaslán vládě/.test(body)) faze = 'čeká na stanovisko vlády';
  const pick = (re) => (body.match(re) || [])[1];
  // pozměňovací návrhy
  const pn = [];
  const i = t.indexOf('Písemné pozměňovací návrhy');
  if (i > 0) {
    const seg = t.slice(i).split(/<\/table>/i)[0];
    for (const r of seg.split(/<tr/i).slice(1)) {
      const c = [...r.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((x) => x[1]);
      if (c.length < 4) continue;
      pn.push({ cislo: strip(c[0]), autor: strip(c[1]), idd: (c[2].match(/idd=(\d+)/) || [])[1], popis: strip(c[3]), datum: strip(c[4] || '') });
    }
  }
  return {
    ct, faze,
    nazev_kratky: strip((t.match(/Sněmovní tisk\s*<[^>]*>?\s*\d+\s*<\/[^>]+>\s*([\s\S]*?)<\/h1>/i) || [])[1] || ''),
    pid: pick(/PID ([A-Z0-9]+)/),
    stanovisko_vlady: pick(/tisk \d+\/1 \( ?(souhlas|nesouhlas|neutrální)/),
    sbirka: pick(/pod číslem (\d+\/20\d\d) Sb/),
    dalsi: pick(/(Další projednávání možné (?:od|do) [^.]*\d{4})/),
    prubeh: body.slice(0, 3000),
    pn,
    url: `${BASE}historie.sqw?o=${OBDOBI}&T=${ct}`
  };
}

function docxText(buf) {
  const dir = mkdtempSync(join(tmpdir(), 'psp-'));
  try {
    const f = join(dir, 'f.docx');
    writeFileSync(f, buf);
    const xml = execFileSync('unzip', ['-p', f, 'word/document.xml'], { maxBuffer: 64 * 1024 * 1024 }).toString('utf8');
    return xml.replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\n\s*\n/g, '\n');
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

export async function tiskText(ct, ct1 = 0) {
  const page = await get(`${BASE}text/tiskt.sqw?O=${OBDOBI}&CT=${ct}&CT1=${ct1}`);
  const m = page.match(/orig2\.sqw\?idd=(\d+)"[^>]*>[^<]*\.docx/i);
  if (!m) throw new Error('docx nenalezen pro tisk ' + ct + '/' + ct1);
  return docxText(await get(`${BASE}text/orig2.sqw?idd=${m[1]}`, true));
}
export async function pnText(idd) { return docxText(await get(`${BASE}text/orig2.sqw?idd=${idd}`, true)); }

function tracked() {
  const d = JSON.parse(readFileSync(new URL('../data/navrhy.json', import.meta.url), 'utf8'));
  return d.navrhy.filter((n) => n.tisk).map((n) => n.tisk);
}
function vyrazene() {
  try { return Object.keys(JSON.parse(readFileSync(new URL('../data/vyrazene.json', import.meta.url), 'utf8')).tisky); } catch { return []; }
}

const [cmd, ...args] = process.argv.slice(2);
const out = (x) => process.stdout.write(typeof x === 'string' ? x : JSON.stringify(x, null, 1) + '\n');
try {
  if (cmd === 'scan') {
    const known = new Set([...tracked(), ...vyrazene()]);
    const all = await listTisky();
    const zakony = all.filter((r) => r.sub === 0 && /zákon/i.test(r.typ || ''));
    out({
      celkem_navrhu_zakonu: zakony.length,
      kandidati: zakony.filter((r) => !known.has(r.ct) && KLICOVA_SLOVA.test(r.nazev)),
      ostatni_nove_nazvy: zakony.filter((r) => !known.has(r.ct) && !KLICOVA_SLOVA.test(r.nazev)).map((r) => r.ct + ' ' + r.nazev.slice(0, 160))
    });
  } else if (cmd === 'status') {
    out(await Promise.all(args.map(status)));
  } else if (cmd === 'tracked') {
    const res = [];
    for (const ct of tracked()) res.push(await status(ct));
    out(res);
  } else if (cmd === 'text') {
    out(await tiskText(args[0], args[1] || 0));
  } else if (cmd === 'pn') {
    out(await pnText(args[0]));
  } else {
    out('Použití: scan | status <ct...> | tracked | text <ct> [ct1] | pn <idd>\n');
  }
} catch (e) { console.error(e.message); process.exit(1); }

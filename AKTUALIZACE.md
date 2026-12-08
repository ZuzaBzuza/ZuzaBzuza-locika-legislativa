# Týdenní aktualizace sledovače (instrukce pro plánovanou úlohu)

Tento soubor čte automatická úloha Claude Code, která běží **každou neděli ve 20:00 (Europe/Prague)**.
Cíl: aktualizovat `data/*.json`, přidat týdenní přehled, pushnout do `main` a poslat upozornění.

Web sleduje legislativu k **ochraně dětí před násilím** pro Centrum LOCIKA (tým: PR, lobbing, právničky).
Sledujeme komplexně situaci ohrožených dětí, včetně návrhů, které sledované zákony mění jen okrajově.

## Sledované předpisy
Trestní zákoník, trestní řád, zákon o obětech TČ (45/2013), zákon o SPOD (359/1999), rodinné právo v OZ,
ZŘS (292/2013), zákon o rejstříku trestů (dětský certifikát, 269/1994), zákon o sociálních službách (108/2006),
zákon o policii / vykázání (273/2008), soudnictví ve věcech mládeže (218/2003), školský zákon (prevence),
reforma péče o ohrožené děti (zákon o podpoře ohrožených dětí), prováděcí vyhlášky k nim, legislativa EU.
Sledujeme od zveřejnění v ODOK (eKLEP) přes Sněmovnu a Senát **až do účinnosti**. Návrhy z minulých volebních období ne.

## Postup

1. **Sněmovna**
   - `node scripts/psp.mjs tracked` → porovnej `faze`, `pn`, `pid`, `sbirka` s `data/navrhy.json`. Každou změnu zapiš (fáze, `faze_detail`, `dalsi_krok`).
   - Nové pozměňovací návrhy (PN) u sledovaných tisků: přečti `node scripts/psp.mjs pn <idd>`. Do `pn` zapiš jen věcné PN: kdo, co chce, odůvodnění (1–2 věty), `deti` = pro / proti / smíšené / neutrální, odkaz `https://www.psp.cz/sqw/text/orig2.sqw?idd=<idd>`. Desítky obdobných PN (např. ke každému druhu zvířete) shrň jednou větou v `detail`.
   - Po 3. čtení zjisti, které PN byly přijaty (usnesení Sněmovny nebo stenozáznam), a uveď to u PN v `stav`.
   - `node scripts/psp.mjs scan` → `kandidati` jsou nové tisky podle klíčových slov. Projdi i `ostatni_nove_nazvy`: sběrné zákony mohou sledované předpisy měnit jen okrajově. Relevantní přidej do `navrhy.json`, nerelevantní s krátkým důvodem do `data/vyrazene.json`.
   - Text a důvodová zpráva: `node scripts/psp.mjs text <ct>`.

2. **ODOK / eKLEP** (připomínková řízení)
   - curl na odok.gov.cz je blokovaný. Použij **WebFetch**: `https://odok.gov.cz/portal/veklep/materialy/json?page=1`, 2, 3… Pokračuj, dokud datum aktualizace nebude starší než minulá aktualizace (`aktualizovano` v `navrhy.json`).
   - Relevantní materiály přidej s fází `připomínkové řízení`. Detail: `https://odok.gov.cz/portal/veklep/material/<PID>/`, připomínky: `https://odok.gov.cz/portal/veklep/material/pripominky/<PID>/`.
   - Přílohy s připomínkami jsou .docx. WebFetch je uloží jako soubor a text z nich dostaneš přes `unzip -p <soubor> word/document.xml`.
   - **Připomínky:** jen substantivní, legislativně technické vynech. U každé: `postoj` PRO / PROTI / SMÍŠENÝ (k návrhu jako celku), `deti` pro / proti / smíšené (dopad na ochranu dětí), `zasadni`, odkaz na originál. Do `velci_podporovatele` a `velci_kritici` uveď klíčové aktéry (ochránce práv dětí, MPSV, MSp, ČAK, soudy, NNO).
   - U vládních návrhů, které už jsou ve Sněmovně, najdeš PID v průběhu tisku.

3. **Senát a e-Sbírka**: u návrhů ve fázi Senát nebo prezident sleduj senat.cz. Po vyhlášení doplň číslo ve Sbírce a datum účinnosti (e-sbirka.gov.cz). Po nabytí účinnosti nastav fázi `účinné`. Takový návrh ve sledování zůstane ještě 4 týdny, pak ho přesuň do `vyrazene.json`.

4. **Postoje týmu**: spusť `node scripts/postoje.mjs` (stáhne CSV z `data/postoje.json` → `csv_url` (publikovaná Google tabulka) a zapíše postoje; varování o neznámých hodnotách uveď v upozornění). Pokud je `csv_url` prázdné, krok přeskoč a v upozornění to zmiň. Sloupce poznáš podle začátku názvu: `ID`, `Sněmovní tisk`, `Název`, `Postoj LOCIKY…`, `Priorita…`. Zapiš do `postoje.postoje` jako `{ "<ID>": { "postoj": "...", "priorita": "..." } }` (prázdné buňky vynech) a nastav `aktualizovano`. **Postoje nikdy neměň podle sebe.** Tvůj návrh patří jen do `claude_postoj` a `claude_priorita` v `navrhy.json`. Do tabulky zapisovat neumíš: nové návrhy vypiš v upozornění jako řádky k doplnění (ID, tisk, název, tvůj návrh postoje a priority).

5. **Nové návrhy**: použij stejnou strukturu jako stávající položky v `navrhy.json`. Id je `pst-10-<tisk>`, u ODOK `odok-<PID>`. Služby LOCIKY (id) najdeš v `data/ciselniky.json`, zákony taky tam. `okrajove: true` použij, pokud se návrh netýká služeb LOCIKY ani přímo ochrany dětí před násilím.

6. **Týdenní přehled**: na začátek `data/tydenni.json` → `tydny` přidej záznam `{datum, obdobi, uvod, polozky[], poznamka}`. Položky mají `typ`: `novy` (nový návrh), `zmena` (posun ve fázi, přijaté PN), `pozor` (blíží se hlasování nebo konec lhůty k připomínkám, kde má smysl, aby tým jednal). Řaď od nejdůležitějšího. Piš stručně a česky, s čísly tisků.

7. **Kontrola**: `node -e` ověř, že všechny JSON soubory jdou naparsovat. Nastav `aktualizovano` v `navrhy.json` na dnešní datum.

8. **Commit a push** přímo do `main`: `git commit -m "Týdenní aktualizace YYYY-MM-DD"` a `git push origin HEAD:main`.

9. **Upozornění e-mailem**: založ issue přes REST API (GraphQL `gh issue` v cloudu nefunguje):
   ```
   REPO=$(git remote get-url origin | sed -E 's#.*github.com[:/]##; s#\.git$##')
   gh api repos/$REPO/issues -f title="Týdenní přehled legislativy – DD. MM. YYYY" -f body="$(cat /tmp/souhrn.md)"
   ```
   Tělo: 3–8 nejdůležitějších bodů týdne, každý s odkazem na sněmovní tisk nebo ODOK, a odkaz na web. Pokud se nic nezměnilo, pošli krátké „Tento týden beze změn“.

## Zásady
- Každé tvrzení musí mít odkaz na originál. Co nevíš jistě, označ („ověřit“), nevymýšlej.
- Nepřepisuj ručně vyplněné postoje týmu.
- Hodnocení „pro/proti ochraně dětí“ je pomůcka. Piš ho věcně a stručně.

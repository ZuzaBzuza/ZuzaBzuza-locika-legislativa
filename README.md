# Sledovač legislativy – Centrum LOCIKA

Přehled legislativních návrhů, které se týkají ochrany dětí před násilím: od připomínkového řízení (ODOK/eKLEP) přes Sněmovnu a Senát až po účinnost.

- **Web:** GitHub Pages (`index.html` + data v `data/`)
- **Aktualizace:** každou neděli ve 20:00 ji dělá plánovaná úloha Claude Code podle [AKTUALIZACE.md](AKTUALIZACE.md)
- **Postoje a priority týmu:** Google tabulka, přenáší se každou neděli

## Soubory
| Soubor | Obsah |
|---|---|
| `data/navrhy.json` | sledované návrhy (shrnutí, detail, fáze, připomínky, pozměňovací návrhy, služby) |
| `data/tydenni.json` | týdenní přehledy |
| `data/postoje.json` | postoje týmu převzaté z Google tabulky |
| `data/ciselniky.json` | služby LOCIKY, zákony, fáze, postoje |
| `data/vyrazene.json` | posouzené, ale nesledované tisky |
| `scripts/psp.mjs` | pomocný skript pro web Sněmovny (Node 18+, bez závislostí) |

## Náhled u sebe
Stránka načítá data přes `fetch`, takže je potřeba ji otevřít přes jednoduchý server, např. `npx serve .`, nebo v prohlížeči s povoleným přístupem k souborům.

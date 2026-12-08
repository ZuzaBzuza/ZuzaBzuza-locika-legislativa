(function () {
  'use strict';

  const state = { navrhy: [], cis: null, postoje: {}, tydny: [], meta: {} };
  const $ = (s) => document.querySelector(s);
  const FAV_KEY = 'locika-oblibene';
  let fav = new Set();
  try { fav = new Set(JSON.parse(localStorage.getItem(FAV_KEY) || '[]')); } catch (e) { fav = new Set(); }
  function saveFav() { try { localStorage.setItem(FAV_KEY, JSON.stringify([...fav])); } catch (e) { /* prohlížeč neukládá */ } }

  // Pořadí fází pro ukazatel průběhu (zjednodušené kroky)
  const KROKY = ['Připomínky', 'Vláda', '1. čtení', 'Výbory', '2. čtení', '3. čtení', 'Senát', 'Prezident', 'Sbírka', 'Účinnost'];
  const FAZE_KROK = {
    'připomínkové řízení': 0, 'vláda': 1, 'čeká na stanovisko vlády': 1,
    'čeká na 1. čtení': 2, 'výbory (po 1. čtení)': 3, '2. čtení': 4, '3. čtení': 5,
    'schváleno Sněmovnou': 6, 'Senát': 6, 'prezident': 7,
    'vyhlášeno – čeká na účinnost': 8, 'účinné': 9, 'zamítnuto / vzato zpět': -1
  };
  const PRIO = { 'vysoká': 0, 'střední': 1, 'nízká': 2 };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  // jen **tučně**
  function md(s) { return esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>'); }
  function fmtDate(iso) {
    if (!iso) return '';
    const [y, m, d] = iso.split('-').map(Number);
    return d + '. ' + m + '. ' + y;
  }
  function url(u) { return /^https?:\/\//.test(u || '') ? esc(u) : '#'; }

  function postojFor(n) {
    const p = state.postoje[n.id] || state.postoje[n.tisk ? 'tisk ' + n.tisk : ''] || {};
    return {
      postoj: p.postoj || '', priorita: p.priorita || '',
      team: !!(p.postoj || p.priorita),
      aiPostoj: n.claude_postoj || '', aiPriorita: n.claude_priorita || ''
    };
  }
  function effPrio(n) { const p = postojFor(n); return p.priorita || p.aiPriorita; }

  async function load() {
    const get = (f) => fetch(f, { cache: 'no-store' }).then((r) => { if (!r.ok) throw new Error(f); return r.json(); });
    try {
      const [nv, cis, po, ty] = await Promise.all([
        get('data/navrhy.json'), get('data/ciselniky.json'),
        get('data/postoje.json').catch(() => ({ postoje: {} })), get('data/tydenni.json')
      ]);
      state.navrhy = nv.navrhy; state.meta.aktualizovano = nv.aktualizovano;
      state.cis = cis; state.postoje = po.postoje || {}; state.meta.tabulka = po.tabulka_url; state.meta.postojeAkt = po.aktualizovano;
      state.tydny = ty.tydny || [];
    } catch (e) {
      $('#list').innerHTML = '<p class="empty">Data se nepodařilo načíst (' + esc(e.message) + ').</p>';
      return;
    }
    renderMeta(); fillFilters(); readHash(); render(); renderWeek();
  }

  function renderMeta() {
    let h = 'Aktualizováno ' + esc(fmtDate(state.meta.aktualizovano));
    if (state.meta.tabulka) h += '<br><a href="' + url(state.meta.tabulka) + '" target="_blank" rel="noopener">Tabulka postojů týmu ↗</a>';
    else h += '<br><span>Tabulka postojů: zatím nepropojena</span>';
    $('#meta').innerHTML = h;
  }

  function opt(sel, items) {
    const el = $(sel);
    items.forEach(([v, t]) => { const o = document.createElement('option'); o.value = v; o.textContent = t; el.appendChild(o); });
  }
  function fillFilters() {
    const c = state.cis;
    const used = new Set(state.navrhy.flatMap((n) => n.zakony));
    opt('#f-zakon', c.zakony.filter((z) => used.has(z.id)).map((z) => [z.id, z.nazev]));
    opt('#f-sluzba', c.sluzby.map((s) => [s.id, s.nazev]));
    opt('#f-postoj', c.postoje.map((p) => [p, p]).concat([['__nevyplneno', 'nevyplněno týmem']]));
    opt('#f-priorita', c.priority.map((p) => [p, p]));
    const usedF = new Set(state.navrhy.map((n) => n.faze));
    opt('#f-faze', c.faze.filter((f) => usedF.has(f)).map((f) => [f, f]));
    document.querySelectorAll('#filters input, #filters select').forEach((el) => el.addEventListener('input', () => { writeHash(); render(); }));
  }

  const F = ['q', 'zakon', 'sluzba', 'postoj', 'priorita', 'faze', 'sort'];
  function writeHash() {
    const p = new URLSearchParams();
    F.forEach((k) => { const v = $('#f-' + k).value; if (v) p.set(k, v); });
    if ($('#f-okrajove').checked) p.set('okrajove', '1');
    if ($('#f-oblibene').checked) p.set('oblibene', '1');
    history.replaceState(null, '', p.toString() ? '#' + p.toString() : location.pathname);
  }
  function readHash() {
    const p = new URLSearchParams(location.hash.slice(1));
    F.forEach((k) => { if (p.get(k)) $('#f-' + k).value = p.get(k); });
    $('#f-okrajove').checked = p.get('okrajove') === '1';
    $('#f-oblibene').checked = p.get('oblibene') === '1';
  }

  function matches(n) {
    const q = $('#f-q').value.trim().toLowerCase();
    const z = $('#f-zakon').value, s = $('#f-sluzba').value, po = $('#f-postoj').value, pr = $('#f-priorita').value, fa = $('#f-faze').value;
    const jenFav = $('#f-oblibene').checked;
    if (jenFav && !fav.has(n.id)) return false;
    if (!jenFav && !$('#f-okrajove').checked && n.okrajove && !z && !s && !q) return false;
    if (z && !n.zakony.includes(z)) return false;
    if (s && !n.sluzby.includes(s)) return false;
    if (fa && n.faze !== fa) return false;
    const p = postojFor(n);
    if (po === '__nevyplneno' && p.postoj) return false;
    if (po && po !== '__nevyplneno' && p.postoj !== po) return false;
    if (pr && effPrio(n) !== pr) return false;
    if (q) {
      const hay = [n.tisk, n.nazev, n.kratce, n.shrnuti, n.predkladatel, (n.detail || []).join(' '),
        (n.pn || []).map((x) => x.autor + ' ' + x.co).join(' '),
        ((n.pripominky || {}).polozky || []).map((x) => x.kdo + ' ' + x.text).join(' ')].join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  }

  function render() {
    const sort = $('#f-sort').value || 'priorita';
    const list = state.navrhy.filter(matches);
    list.sort((a, b) => {
      if (sort === 'faze') return (FAZE_KROK[b.faze] ?? 0) - (FAZE_KROK[a.faze] ?? 0);
      if (sort === 'podano') return (b.podano || '').localeCompare(a.podano || '');
      return (PRIO[effPrio(a)] ?? 3) - (PRIO[effPrio(b)] ?? 3) || (FAZE_KROK[b.faze] ?? 0) - (FAZE_KROK[a.faze] ?? 0);
    });
    const hidden = state.navrhy.filter((n) => n.okrajove).length;
    $('#count').textContent = 'Zobrazeno ' + list.length + ' z ' + state.navrhy.length + ' návrhů' +
      (!$('#f-okrajove').checked && hidden ? ' · okrajové návrhy jsou skryté' : '');
    $('#list').innerHTML = list.length ? list.map(card).join('') : '<p class="empty">' + ($('#f-oblibene').checked && !fav.size ? 'Zatím nemáte žádné oblíbené návrhy. Označte je hvězdičkou ☆ u návrhu.' : 'Žádný návrh neodpovídá filtrům.') + '</p>';
  }

  function svcName(id) { const s = state.cis.sluzby.find((x) => x.id === id); return s ? s.nazev : id; }
  function lawName(id) { const s = state.cis.zakony.find((x) => x.id === id); return s ? s.nazev : id; }

  function progress(n) {
    const k = FAZE_KROK[n.faze];
    if (k === -1) return '<div class="progress-lbl"><b>Zamítnuto / vzato zpět</b></div>';
    const bars = KROKY.map((t, i) => '<span title="' + esc(t) + '" class="' + (i < k ? 'done' : i === k ? 'now' : '') + '"></span>').join('');
    return '<div class="progress" aria-hidden="true">' + bars + '</div>' +
      '<div class="progress-lbl"><span>Fáze: <b>' + esc(n.faze) + '</b></span>' + (n.dalsi_krok ? '<span>Další krok: ' + esc(n.dalsi_krok) + '</span>' : '') + '</div>';
  }

  function card(n) {
    const p = postojFor(n);
    const postoj = p.postoj
      ? '<span class="pill team" title="Postoj týmu LOCIKA">' + esc(p.postoj) + '</span>'
      : (p.aiPostoj ? '<span class="pill ai" title="Návrh od Clauda – tým zatím nevyplnil">návrh: ' + esc(p.aiPostoj) + '</span>' : '');
    const prioV = p.priorita || p.aiPriorita;
    const prio = prioV ? '<span class="pill prio-' + esc(prioV) + (p.priorita ? '' : ' ai') + '" title="' + (p.priorita ? 'Priorita týmu' : 'Navržená priorita (Claude)') + '">priorita: ' + esc(prioV) + '</span>' : '';
    const d = n.dopad_deti || {};
    const tiskLink = n.tisk ? '<a href="https://www.psp.cz/sqw/historie.sqw?o=10&T=' + encodeURIComponent(n.tisk) + '" target="_blank" rel="noopener">Sněmovní tisk ' + esc(n.tisk) + '</a> · ' : '';
    return '<article class="card' + (n.okrajove ? ' okrajove' : '') + '" id="' + esc(n.id) + '">' +
      '<div class="card-head"><div>' +
        '<h3><button type="button" class="star' + (fav.has(n.id) ? ' on' : '') + '" data-fav="' + esc(n.id) + '" aria-pressed="' + fav.has(n.id) + '" title="' + (fav.has(n.id) ? 'Odebrat z oblíbených' : 'Přidat do oblíbených') + '">' + (fav.has(n.id) ? '★' : '☆') + '</button>' + esc(n.kratce) + '</h3>' +
        '<div class="tisk">' + tiskLink + esc(n.predkladatel) + (n.podano ? ' · předloženo ' + esc(fmtDate(n.podano)) : '') + '</div>' +
      '</div><div class="side">' + postoj + prio + '</div></div>' +
      progress(n) +
      '<p class="shrnuti">' + md(n.shrnuti) + '</p>' +
      '<div class="row"><span class="lbl">Dopad na děti:</span><span class="deti ' + esc(d.hodnoceni || 'neutrální') + '">' + esc(d.hodnoceni || '—') + '</span>' +
        ((n.pripominky && n.pripominky.polozky && n.pripominky.polozky.length) ? '<span class="chip">' + n.pripominky.polozky.length + ' připomínky</span>' : '') +
        ((n.pn && n.pn.length) ? '<span class="chip">' + n.pn.length + ' pozměňovacích návrhů</span>' : '') + '</div>' +
      '<div class="row"><span class="lbl">Služby:</span>' + n.sluzby.map((s) => '<span class="chip svc">' + esc(svcName(s)) + '</span>').join('') + '</div>' +
      '<div class="row"><span class="lbl">Zákony:</span>' + n.zakony.map((z) => '<span class="chip">' + esc(lawName(z)) + '</span>').join('') + '</div>' +
      '<details><summary>Detail, připomínky a pozměňovací návrhy</summary><div class="det">' + detail(n) + '</div></details>' +
      '</article>';
  }

  function detail(n) {
    let h = '<p class="note">' + esc(n.nazev) + '</p>';
    if (n.detail && n.detail.length) h += '<h4>Co návrh mění</h4><ul>' + n.detail.map((x) => '<li>' + md(x) + '</li>').join('') + '</ul>';
    if (n.dopad_deti && n.dopad_deti.text) h += '<h4>Dopad na děti</h4><p>' + md(n.dopad_deti.text) + '</p>';
    h += '<h4>Průběh</h4><p>' + md(n.faze_detail || '') + '</p>';
    if (n.stanovisko_vlady) h += '<p class="note">Stanovisko vlády: ' + esc(n.stanovisko_vlady) + '</p>';

    const pr = n.pripominky || {};
    h += '<h4>Připomínky</h4>';
    if (pr.stav) h += '<p class="note">' + md(pr.stav) + '</p>';
    if ((pr.velci_podporovatele || []).length) h += '<p class="big"><span class="badge pro">PRO</span> Hlavní podporovatelé: <b>' + esc(pr.velci_podporovatele.join(', ')) + '</b></p>';
    if ((pr.velci_kritici || []).length) h += '<p class="big"><span class="badge proti">PROTI</span> Hlavní kritici: <b>' + esc(pr.velci_kritici.join(', ')) + '</b></p>';
    if ((pr.polozky || []).length) {
      h += '<div class="items">' + pr.polozky.map((x) =>
        '<div class="item"><div class="item-head"><strong>' + esc(x.kdo) + '</strong>' +
        '<span class="badge ' + esc((x.postoj || '').toLowerCase()) + '">' + esc(x.postoj) + ' návrh</span>' +
        '<span class="deti ' + esc(x.deti) + '">' + (x.deti === 'pro' ? 'pro ochranu dětí' : x.deti === 'proti' ? 'proti ochraně dětí' : 'ochrana dětí: ' + esc(x.deti)) + '</span>' +
        (x.zasadni ? '<span class="chip">zásadní</span>' : '') + '</div>' +
        '<p>' + md(x.text) + '</p>' + (x.url ? '<a href="' + url(x.url) + '" target="_blank" rel="noopener">Originál připomínek ↗</a>' : '') + '</div>').join('') + '</div>';
    }

    h += '<h4>Pozměňovací návrhy</h4>';
    if ((n.pn || []).length) {
      h += '<div class="items">' + n.pn.map((x) =>
        '<div class="item"><div class="item-head"><strong>' + esc(x.autor) + '</strong><span class="chip">SD ' + esc(x.cislo) + '</span>' +
        '<span class="deti ' + esc(x.deti) + '">' + (x.deti === 'pro' ? 'pro ochranu dětí' : x.deti === 'proti' ? 'proti ochraně dětí' : 'ochrana dětí: ' + esc(x.deti)) + '</span>' +
        (x.stav ? '<span class="chip">' + esc(x.stav) + '</span>' : '') + '</div>' +
        '<p><b>Co chce:</b> ' + md(x.co) + '</p>' +
        (x.oduvodneni ? '<p class="why"><b>Odůvodnění:</b> ' + md(x.oduvodneni) + '</p>' : '') +
        (x.url ? '<a href="' + url(x.url) + '" target="_blank" rel="noopener">Text PN ↗</a>' : '') + '</div>').join('') + '</div>';
    } else h += '<p class="note">Zatím žádné.</p>';

    if (n.claude_zduvodneni) h += '<h4>Poznámka k postoji (návrh Claude)</h4><p class="note">' + md(n.claude_zduvodneni) + '</p>';
    h += '<h4>Originální dokumenty</h4><div class="links">' + (n.odkazy || []).map((o) => '<a href="' + url(o.url) + '" target="_blank" rel="noopener">' + esc(o.label) + ' ↗</a>').join('') + '</div>';
    return h;
  }

  function renderWeek() {
    const tags = { novy: 'NOVÉ', zmena: 'ZMĚNA', pozor: 'POZOR' };
    $('#tab-tyden').innerHTML = state.tydny.length ? state.tydny.map((w) =>
      '<article class="week"><h2>' + esc(w.obdobi || ('Týden do ' + fmtDate(w.datum))) + '</h2>' +
      '<div class="when">' + esc(fmtDate(w.datum)) + '</div>' + (w.uvod ? '<p>' + md(w.uvod) + '</p>' : '') +
      '<ul>' + (w.polozky || []).map((p) => '<li><span class="tag ' + esc(p.typ) + '">' + esc(tags[p.typ] || p.typ) + '</span><div>' + md(p.text) +
        (p.id ? '<a class="jump" href="#" data-jump="' + esc(p.id) + '">zobrazit návrh →</a>' : '') + '</div></li>').join('') + '</ul>' +
      (w.poznamka ? '<p class="pozn">' + md(w.poznamka) + '</p>' : '') + '</article>').join('')
      : '<p class="empty">Zatím žádný týdenní přehled.</p>';
  }

  function showTab(t) {
    document.querySelectorAll('.tab').forEach((b) => { const on = b.dataset.tab === t; b.classList.toggle('active', on); b.setAttribute('aria-selected', on); });
    ['navrhy', 'tyden', 'info'].forEach((x) => { $('#tab-' + x).hidden = x !== t; });
  }
  document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));
  document.addEventListener('click', (e) => {
    const s = e.target.closest('[data-fav]');
    if (s) {
      const id = s.dataset.fav;
      if (fav.has(id)) fav.delete(id); else fav.add(id);
      saveFav();
      const on = fav.has(id);
      s.classList.toggle('on', on); s.textContent = on ? '★' : '☆'; s.setAttribute('aria-pressed', on);
      s.title = on ? 'Odebrat z oblíbených' : 'Přidat do oblíbených';
      if ($('#f-oblibene').checked && !on) render();
      return;
    }
    const j = e.target.closest('[data-jump]');
    if (!j) return;
    e.preventDefault();
    ['q', 'zakon', 'sluzba', 'postoj', 'priorita', 'faze'].forEach((k) => { $('#f-' + k).value = ''; });
    $('#f-oblibene').checked = false;
    $('#f-okrajove').checked = true; render(); showTab('navrhy');
    const el = document.getElementById(j.dataset.jump);
    if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1700); }
  });

  load();
})();

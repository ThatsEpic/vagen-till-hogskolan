/* =====================================================================
   app.js – gränssnitt. Bygger på Merit (engine.js) och SeedData (data.js).
   ===================================================================== */
(function () {
  'use strict';
  const M = window.Merit, D = window.SeedData;
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (x, d = 2) => (x === null || x === undefined || isNaN(x)) ? '–' : Number(x).toFixed(d).replace('.', ',');
  const num = v => { const n = parseFloat(String(v == null ? '' : v).replace(',', '.')); return isNaN(n) ? null : n; };
  const KEY = 'hogskolevagen-v1';
  let uidSeq = 1;

  // ---------------- Utbildningar: exempel + alla program från UHR ----------------
  const SR = window.Search;
  const keyOf = (namn, lar, ort) => SR.plain(namn) + '|' + SR.plain(lar) + '|' + SR.plain(ort);
  /** Exempelprogrammen (handgjorda krav) + alla program från UHR (HT 2026). Samma utbildning får nyaste siffrorna. */
  function buildBasePrograms() {
    const out = D.PROGRAMS.map(p => Object.assign({}, p, { krav: p.krav.slice() }));
    const U = window.UHRData; if (!U) return out;
    const idx = new Map(out.map((p, i) => [keyOf(p.namn, p.larosate, p.ort), i]));
    U.rows.forEach(([kod, namn, larosate, ort, BI, BII, HP, takt, form, examen]) => {
      if (/master|magister|specialist|licentiat|forskar/i.test(examen + ' ' + namn) && !/civilingenjör|läkar|psykolog|jurist|lärar/i.test(namn)) return; // kräver redan en examen
      if (/senare del|ej åk 1|endast till åk|ej termin 1|termin [2-9]\b|vidareutbildning|kompletterande pedagogisk|utländsk|kompletteringsutbildning/i.test(namn)) return; // inte för nybörjare
      const extra = { kod, termin: U.termin, urval: U.urval, BI, BII, HP, kalla: 'UHR antagningsstatistik ' + U.termin + ', urval 2', takt, form, examen };
      const hit = idx.get(keyOf(namn, larosate, ort));
      if (hit !== undefined) { Object.assign(out[hit], extra); return; }
      const krav = SR.guessKrav(namn);
      out.push(Object.assign({ namn, larosate, ort, krav: krav || [], kravOkand: !krav, kravGissad: !!krav, kategori: SR.guessCategory(namn) || 'Övrigt', not: '', exempel: false, uhr: true }, extra));
    });
    return out;
  }
  const BASE = buildBasePrograms();

  // ---------------- State ----------------
  const defaultState = () => ({
    mode: 'kurser', examType: 'hf', hp: '', rows: [], direct: { jt: '', mp: '', jt2: '', tokens: [] },
    userPrograms: [], kravEdits: {}, removedKods: [],
    filter: { q: '', cat: '', sort: 'status', status: '', nearB: 1.0, nearH: 0.1 }, tab: 'mal',
    goal: { name: '', key: '', kod: '', done: {}, celebrated: '' },
    settings: { gradeSys: 'af' },
  });
  let S;
  try { S = Object.assign(defaultState(), JSON.parse(localStorage.getItem(KEY) || 'null') || {}); } catch (e) { S = defaultState(); }
  // Sparat läge från en äldre version kan ha annat format – rensa bort det som inte känns igen.
  if (!Array.isArray(S.rows)) S.rows = [];
  S.rows = S.rows.filter(r => r && typeof r === 'object' && M.COURSE[r.id]);
  if (!Array.isArray(S.userPrograms)) S.userPrograms = [];
  if (Array.isArray(S.programs)) { // äldre version sparade hela listan – behåll bara egna importer
    S.programs.filter(p => p && !p.exempel && Array.isArray(p.krav) && p.kod).forEach(p => { if (!S.userPrograms.some(x => x.kod === p.kod)) S.userPrograms.push(p); });
  }
  if (!S.kravEdits || typeof S.kravEdits !== 'object') S.kravEdits = {};
  if (!Array.isArray(S.removedKods)) S.removedKods = [];
  let LIVE = null, FEED = [];
  /** Bygger S.programs = grunddata + egna importer, med egna ändringar av krav och borttagna program. */
  function rebuildPrograms() {
    const list = BASE.map(p => Object.assign({}, p, { krav: p.krav.slice() }));
    const idx = new Map(list.map((p, i) => [p.kod, i]));
    // Aktuella krav från Skolverkets databas (krav-live.json, uppdateras automatiskt) går före gissade krav.
    if (LIVE && LIVE.programs) Object.entries(LIVE.programs).forEach(([kod, v]) => {
      const i = idx.get(kod); if (i === undefined || !Array.isArray(v)) return;
      const p = list[i]; p.kravLive = { model: v[1], term: v[2], checked: LIVE.checked, parsed: Array.isArray(v[0]), text: v[3] || '' };
      if (Array.isArray(v[0])) Object.assign(p, { krav: v[0].filter(t => M.REQ[t]), kravOkand: false, kravGissad: false });
    });
    S.userPrograms.forEach(p => { const c = Object.assign({}, p, { krav: (p.krav || []).slice() }); if (idx.has(p.kod)) list[idx.get(p.kod)] = c; else { idx.set(p.kod, list.length); list.push(c); } });
    Object.entries(S.kravEdits).forEach(([kod, krav]) => { const i = idx.get(kod); if (i !== undefined) Object.assign(list[i], { krav: krav.slice(), kravOkand: false, kravGissad: false }); });
    S.programs = list.filter(p => !S.removedKods.includes(p.kod));
    evalCache.clear();
  }
  const evalCache = new Map();
  rebuildPrograms();
  if (!S.direct || typeof S.direct !== 'object') S.direct = defaultState().direct;
  if (!Array.isArray(S.direct.tokens)) S.direct.tokens = [];
  if (!S.filter || typeof S.filter !== 'object') S.filter = defaultState().filter;
  if (!S.goal || typeof S.goal !== 'object') S.goal = defaultState().goal;
  if (!S.goal.done || typeof S.goal.done !== 'object') S.goal.done = {};
  if (!S.settings || typeof S.settings !== 'object') S.settings = defaultState().settings;
  if (!M.GRADE_SYSTEMS[S.settings.gradeSys]) S.settings.gradeSys = 'af';
  S.rows.forEach(r => { r.uid = uidSeq++; });
  /** Det som sparas (och synkas till kontot): allt utom den stora programlistan. */
  const exportState = () => { const o = Object.assign({}, S, { rows: S.rows.map(r => { const c = Object.assign({}, r); delete c.uid; return c; }) }); delete o.programs; return o; };
  const saveHooks = [];
  const save = () => {
    evalCache.clear();
    try { localStorage.setItem(KEY, JSON.stringify(exportState())); } catch (e) { /* privat läge */ }
    saveHooks.forEach(f => { try { f(); } catch (e) { /* */ } });
  };

  // ---------------- Hjälp: rader ----------------
  function newRow(id, extra) {
    const c = M.COURSE[id] || M.COURSE.Ovr;
    return Object.assign({ uid: uidSeq++, id: c.id, name: c.custom ? '' : c.name, p: c.p, grade: '', lang: '', utokad: false, kompl: false, origGrade: '' }, extra || {});
  }
  /** Rader som har betyg (rader utan betyg = inte lästa än). */
  const gradedRows = () => S.rows.filter(r => r.grade);

  // ---------------- Flikar ----------------
  function showTab(t) {
    S.tab = t; save();
    document.querySelectorAll('nav.tabs button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === t)));
    document.querySelectorAll('section[role=tabpanel]').forEach(s => s.classList.toggle('hidden', s.id !== 'tab-' + t));
    if (t === 'chanser') { renderPrograms(); renderFeed(); }
    if (t === 'statistik') renderStats();
    if (t === 'mal') renderGoal();
    if (t === 'plan') { planAnim = true; renderPlan(); }
    window.scrollTo({ top: 0 });
  }

  // ---------------- Belöningar & feedback ----------------
  // Byggt på forskning: målgradient (Kivetz m.fl. 2006), "endowed progress" (Nunes & Drèze 2006),
  // positiva överraskningar (reward prediction error) och peak-end-regeln. Bara äkta framsteg belönas –
  // inga förlustsiffror, nedräkningar eller slumpbelöningar.
  let planAnim = false, lastMv = null, mvBase = null, mvTimer = null, lastRingPlan = null, nextWid = null;
  const reduceMotion = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const PRAISE = ['Snyggt jobbat! 💪', 'Ett steg närmare! 🚀', 'Du är på gång! 🔥', 'Grymt! ⭐', 'Så ska det se ut! 🙌', 'Starkt – fortsätt så! 💫', 'Yes! Ett uppdrag avklarat 🎯', 'Du bygger din väg! 🛣️'];
  let lastPick = '';
  const pick = a => { let x; do { x = a[Math.floor(Math.random() * a.length)]; } while (x === lastPick && a.length > 1); return (lastPick = x); };
  let toastWrap = null;
  function toast(html, kind) {
    if (!toastWrap) {
      toastWrap = document.createElement('div'); toastWrap.className = 'toasts';
      toastWrap.setAttribute('role', 'status'); toastWrap.setAttribute('aria-live', 'polite');
      document.body.appendChild(toastWrap);
    }
    const t = document.createElement('div'); t.className = 'toast ' + (kind || ''); t.innerHTML = html;
    toastWrap.appendChild(t);
    while (toastWrap.children.length > 3) toastWrap.firstChild.remove();
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 450); }, kind === 'big' ? 4200 : 3000);
  }
  function burst(x, y, n) {
    if (reduceMotion()) return;
    const cols = ['#ff3d8b', '#ff8a3d', '#ffd23f', '#27d3ff', '#22e3b6', '#8d5cff'];
    n = n || 18;
    for (let i = 0; i < n; i++) {
      const s = document.createElement('span'); s.className = 'spark';
      const a = Math.PI * 2 * i / n + Math.random() * .5, d = 36 + Math.random() * 54;
      s.style.left = x + 'px'; s.style.top = y + 'px'; s.style.background = cols[i % cols.length];
      s.style.setProperty('--dx', (Math.cos(a) * d).toFixed(1) + 'px'); s.style.setProperty('--dy', (Math.sin(a) * d).toFixed(1) + 'px');
      document.body.appendChild(s); setTimeout(() => s.remove(), 900);
    }
  }
  function floatText(x, y, txt) {
    if (reduceMotion()) return;
    const s = document.createElement('span'); s.className = 'floaty'; s.textContent = txt;
    s.style.left = x + 'px'; s.style.top = y + 'px'; document.body.appendChild(s); setTimeout(() => s.remove(), 1300);
  }
  /** Räknar upp ett tal från 0 (eller från) till målet. */
  function countUp(el, to, from) {
    if (reduceMotion() || to === null || isNaN(to)) return;
    const suffix = el.dataset.suffix || '', t0 = performance.now(), dur = 950, f = from || 0;
    const step = now => {
      const k = Math.min(1, (now - t0) / dur), ease = 1 - Math.pow(1 - k, 3);
      el.textContent = fmt(f + (to - f) * ease) + suffix;
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  /** Meritvärdet som visas under Mina betyg (för förändringsfeedback). */
  function currentMv() {
    if (S.mode === 'direkt') { const jt = num(S.direct.jt); return jt === null ? null : M.round2(jt + Math.min(2.5, num(S.direct.mp) || 0)); }
    const rows = gradedRows(); if (!rows.length) return null;
    return M.evaluate(rows, [], { examType: S.examType, group: 'BII' }).meritvarde;
  }
  function mvFeedback() {
    const mv = currentMv();
    if (lastMv === null || mv === null || $('#tab-betyg').classList.contains('hidden')) { lastMv = mv; return; }
    if (Math.abs(mv - lastMv) < 0.005) return;
    // Snabba ändringar i följd räknas som en: jämför med värdet innan första ändringen.
    if (mvBase === null) mvBase = lastMv;
    lastMv = mv;
    clearTimeout(mvTimer);
    mvTimer = setTimeout(() => {
      const before = mvBase, d = M.round2(lastMv - before); mvBase = null;
      // Bara förbättringar firas – att snittet rör sig medan man fyller i är inget misslyckande.
      if (d < 0.005) return;
      const k = document.querySelectorAll('#kpis .kpi')[2];
      if (k) { k.classList.remove('bump'); void k.offsetWidth; k.classList.add('bump'); }
      toast('<span class="ti">📈</span><div><b>Meritvärde ' + fmt(before) + ' → ' + fmt(lastMv) + '</b><span class="up">+' + fmt(d) + '</span></div>', 'good');
      if (k && !reduceMotion()) { const r = k.getBoundingClientRect(); burst(r.left + r.width / 2, r.top + r.height / 2, 14); }
    }, 450);
  }
  document.querySelectorAll('nav.tabs button').forEach(b => b.addEventListener('click', () => showTab(b.dataset.tab)));
  document.addEventListener('click', e => { const g = e.target.closest('[data-goto]'); if (g) showTab(g.dataset.goto); });

  // ---------------- Kursväljare (kryssa i lästa kurser + betyg) ----------------
  const GROUPS = [
    ['Svenska', ['Sv1', 'Sv2', 'Sv3', 'Sva1', 'Sva2', 'Sva3'], true],
    ['Engelska', ['En5', 'En6', 'En7'], true],
    ['Matematik', ['Ma1a', 'Ma1b', 'Ma1c', 'Ma2a', 'Ma2b', 'Ma2c', 'Ma3b', 'Ma3c', 'Ma4', 'Ma5', 'MaSpec', 'MaSpec2'], true],
    ['Naturkunskap', ['Nk1a1', 'Nk1a2', 'Nk1b', 'Nk2']],
    ['Biologi', ['Bi1', 'Bi2']],
    ['Fysik', ['Fy1a', 'Fy1b1', 'Fy1b2', 'Fy2']],
    ['Kemi', ['Ke1', 'Ke2']],
    ['Samhällskunskap', ['Sh1a1', 'Sh1a2', 'Sh1b', 'Sh2', 'Sh3']],
    ['Historia', ['Hi1a1', 'Hi1a2', 'Hi1b', 'Hi2a', 'Hi2b', 'Hi3']],
    ['Övriga gymnasiegemensamma', ['Re1', 'Re2', 'Idh1', 'Idh2', 'GA']],
    ['Humaniora & beteendevetenskap', ['Fi1', 'Fi2', 'Ps1', 'Ps2a', 'Ge1', 'Sov', 'Led', 'Int']],
    ['Ekonomi & juridik', ['Fek1', 'Fek2', 'Entr', 'Prj', 'Affj', 'Mark']],
    ['Teknik, data & estetik', ['Tek1', 'Prog1', 'Prog2', 'Webb1', 'Dnt', 'Cad1', 'Kons1', 'Biot', 'Mil', 'Est', 'Bild', 'Mus']],
  ];
  /** Betygsalternativ i det system användaren valt (ett betyg från ett annat system finns kvar som eget alternativ). */
  const gradeOpts = (sel, withEmpty, emptyText) => {
    const list = M.GRADE_SYSTEMS[S.settings.gradeSys].grades.slice();
    if (sel && !list.includes(String(sel))) list.unshift(String(sel));
    return (withEmpty ? '<option value="">' + (emptyText || '–') + '</option>' : '') + list.map(g => '<option' + (g === String(sel) ? ' selected' : '') + '>' + g + '</option>').join('');
  };
  /** Gymnasiearbetet betygssätts bara Godkänt (E) eller Icke godkänt (F). */
  const gaOpts = sel => '<option value="">Betyg</option>' +
    '<option value="E"' + (sel === 'E' ? ' selected' : '') + '>Godkänt</option>' +
    '<option value="F"' + (sel === 'F' ? ' selected' : '') + '>Icke godkänt</option>';
  S.rows.forEach(r => { if (M.COURSE[r.id].ga && r.grade && r.grade !== 'F') r.grade = 'E'; });
  const nl = s => String(s || '').trim().toLowerCase();
  if (!Array.isArray(S.langs)) S.langs = [];
  /** Den rad som hör till en kurs i listan (för moderna språk: samma språk). */
  const rowFor = (id, lang) => S.rows.find(r => r.id === id && (!M.COURSE[id].ml || nl(r.lang) === nl(lang)));
  const languages = () => {
    const out = [];
    S.rows.filter(r => M.COURSE[r.id] && M.COURSE[r.id].ml).forEach(r => { if (!out.some(l => nl(l) === nl(r.lang))) out.push(r.lang || ''); });
    S.langs.forEach(l => { if (!out.some(x => nl(x) === nl(l))) out.push(l); });
    return out;
  };

  function flagsHTML(r) {
    if (!r) return '<div class="flags"></div>';
    return '<div class="flags">' +
      '<label title="Kurs utöver de 2 500 poängen i examen"><input type="checkbox" data-act="utokad"' + (r.utokad ? ' checked' : '') + '> Utökad</label>' +
      '<label title="Läst eller höjd efter gymnasiet, t.ex. på Komvux"><input type="checkbox" data-act="kompl"' + (r.kompl ? ' checked' : '') + '> Komplettering</label>' +
      (r.kompl ? '<label>Tidigare betyg <select data-act="orig">' + gradeOpts(r.origGrade, true, 'ny kurs') + '</select></label>' : '') +
      (M.COURSE[r.id] && M.COURSE[r.id].ga ? '<span>räknas inte i meritvärdet</span>' : '') + '</div>';
  }
  function courseRowHTML(id, lang, label) {
    const c = M.COURSE[id]; const r = rowFor(id, lang);
    return '<div class="crow' + (r ? ' on' : '') + '" data-id="' + id + '"' + (c.ml ? ' data-lang="' + esc(lang) + '"' : '') + '>' +
      '<label class="nm"><input type="checkbox" data-act="check" aria-label="Läst ' + esc(label || c.name) + '"' + (r ? ' checked' : '') + '> ' + esc(label || c.name) + '</label>' +
      '<div class="pts">' + (r ? '<input type="number" data-act="p" min="0" step="50" value="' + esc(r.p) + '" title="Poäng (ändra om din kurs hade annan omfattning)">' : c.p + ' p') + '</div>' +
      '<select data-act="grade" aria-label="Betyg i ' + esc(c.name) + '">' + (c.ga ? gaOpts(r ? r.grade : '') : gradeOpts(r ? r.grade : '', true, 'Betyg')) + '</select>' +
      flagsHTML(r) + '</div>';
  }

  function renderCourses() {
    const open = new Set([...document.querySelectorAll('#picker details[open]')].map(d => d.dataset.g));
    const first = !document.querySelector('#picker details');
    let h = '';
    for (const [g, ids, def] of GROUPS) {
      const n = ids.filter(id => rowFor(id)).length;
      const isOpen = first ? (def || n > 0) : open.has(g);
      h += '<details class="grp" data-g="' + esc(g) + '"' + (isOpen ? ' open' : '') + '><summary>' + esc(g) + '<span class="cnt">' + (n ? n + ' valda' : '') + '</span></summary><div class="inner">' +
        ids.map(id => courseRowHTML(id)).join('') + '</div></details>';
    }
    // Moderna språk
    const langs = languages(); const nML = S.rows.filter(r => M.COURSE[r.id] && M.COURSE[r.id].ml).length;
    h += '<details class="grp" data-g="ML"' + ((first ? nML > 0 || true : open.has('ML')) ? ' open' : '') + '><summary>Moderna språk (steg 1–7)<span class="cnt">' + (nML ? nML + ' valda' : '') + '</span></summary><div class="inner">' +
      '<p class="small muted" style="margin:0 0 6px">Ett block per språk (t.ex. Tyska, Spanska, Franska). Har du börjat på steg 3 i gymnasiet, kryssa bara i de steg du läst där.</p>' +
      langs.map((l, i) => '<div class="lang" data-langblock="' + i + '"><div class="row" style="margin-bottom:6px"><label class="f">Språk<input data-act="langname" data-old="' + esc(l) + '" value="' + esc(l) + '" placeholder="t.ex. Tyska"></label>' +
        '<button class="link" data-act="rmlang" data-lang="' + esc(l) + '">Ta bort språket</button></div>' +
        [1, 2, 3, 4, 5, 6, 7].map(s => courseRowHTML('ML' + s, l, 'Moderna språk ' + s + (l ? ' – ' + l : ''))).join('') + '</div>').join('') +
      '<button class="b" data-act="addlang">+ Lägg till ett språk</button></div></details>';
    // Egna kurser
    const own = S.rows.filter(r => r.id === 'Ovr');
    h += '<details class="grp" data-g="own" open><summary>Egna kurser (sådant som saknas i listan)<span class="cnt">' + (own.length ? own.length + ' st' : '') + '</span></summary><div class="inner">' +
      own.map(r => '<div class="crow on" data-uid="' + r.uid + '"><input class="cn" data-act="cname" value="' + esc(r.name) + '" placeholder="Kursens namn">' +
        '<div class="pts"><input type="number" data-act="p" min="0" step="50" value="' + esc(r.p) + '"></div>' +
        '<select data-act="grade">' + gradeOpts(r.grade, true, 'Betyg') + '</select>' +
        flagsHTML(r).replace('</div>', '<button class="link" data-act="rmown" title="Ta bort">✕ ta bort</button></div>') + '</div>').join('') +
      '<div class="row" style="margin-top:6px"><button class="b primary" id="addOwn" data-act="addown">+ Lägg till egen kurs</button></div></div></details>';
    $('#picker').innerHTML = h;

    const graded = gradedRows();
    const tot = S.rows.filter(r => !r.utokad && !r.kompl).reduce((s, r) => s + (Number(r.p) || 0), 0);
    const ungraded = S.rows.length - graded.length;
    $('#courseCount').innerHTML = '<b>' + S.rows.length + '</b> kurser valda · poäng i examen: <b>' + tot + '</b> av 2 500' +
      (tot > 2500 ? ' <span class="warn">– markera kurser utöver examen som "Utökad"</span>' : tot && tot < 2500 ? ' <span class="muted">(en examen omfattar 2 500 p – lägg till det som fattas)</span>' : '') +
      (ungraded ? ' · <span class="warn">' + ungraded + ' utan betyg räknas inte</span>' : '');
  }

  /** Hitta raden som ett element i listan hör till (skapa den om create = true). */
  function targetRow(el, create) {
    const own = el.closest('[data-uid]'); if (own) return S.rows.find(r => r.uid === Number(own.dataset.uid));
    const cr = el.closest('.crow[data-id]'); if (!cr) return null;
    const id = cr.dataset.id, lang = cr.dataset.lang || '';
    let r = rowFor(id, lang);
    if (!r && create) { r = newRow(id, { lang }); S.rows.push(r); }
    return r;
  }
  function refocus(el) {
    const own = el.closest('[data-uid]'), cr = el.closest('.crow[data-id]'), act = el.dataset.act;
    let sel = null;
    if (own) sel = '[data-uid="' + own.dataset.uid + '"] [data-act="' + act + '"]';
    else if (cr) sel = '.crow[data-id="' + cr.dataset.id + '"]' + (cr.dataset.lang !== undefined ? '[data-lang="' + CSS.escape(cr.dataset.lang) + '"]' : '') + ' [data-act="' + act + '"]';
    const n = sel && document.querySelector('#picker ' + sel); if (n) n.focus();
  }
  const rerender = el => { save(); renderCourses(); renderResult(); if (el) refocus(el); };

  $('#picker').addEventListener('change', e => {
    const el = e.target, act = el.dataset.act; if (!act) return;
    if (act === 'langname') {
      const old = el.dataset.old, nu = el.value.trim();
      S.rows.forEach(r => { if (M.COURSE[r.id] && M.COURSE[r.id].ml && nl(r.lang) === nl(old)) r.lang = nu; });
      S.langs = S.langs.map(l => nl(l) === nl(old) ? nu : l);
      return rerender();
    }
    if (act === 'check') {
      const cr = el.closest('.crow[data-id]'); const id = cr.dataset.id, lang = cr.dataset.lang || '';
      if (el.checked) { if (!rowFor(id, lang)) S.rows.push(newRow(id, { lang })); }
      else S.rows = S.rows.filter(r => r !== rowFor(id, lang));
      return rerender(el);
    }
    const r = targetRow(el, act === 'grade'); if (!r) return;
    if (act === 'grade') r.grade = el.value;
    else if (act === 'p') r.p = Number(el.value) || 0;
    else if (act === 'utokad') r.utokad = el.checked;
    else if (act === 'kompl') { r.kompl = el.checked; if (!r.kompl) r.origGrade = ''; }
    else if (act === 'orig') r.origGrade = el.value;
    else if (act === 'cname') r.name = el.value;
    rerender(el);
  });
  $('#picker').addEventListener('click', e => {
    const el = e.target.closest('[data-act]'); if (!el || el.tagName !== 'BUTTON') return;
    const act = el.dataset.act;
    if (act === 'addlang') { if (!languages().some(l => !l.trim())) S.langs.push(''); rerender(); const ins = document.querySelectorAll('#picker [data-act=langname]'); if (ins.length) { ins[ins.length - 1].focus(); ins[ins.length - 1].scrollIntoView({ block: 'center' }); } }
    else if (act === 'rmlang') { const l = el.dataset.lang; S.rows = S.rows.filter(r => !(M.COURSE[r.id] && M.COURSE[r.id].ml && nl(r.lang) === nl(l))); S.langs = S.langs.filter(x => nl(x) !== nl(l)); rerender(); }
    else if (act === 'rmown') { const uid = Number(el.closest('[data-uid]').dataset.uid); S.rows = S.rows.filter(r => r.uid !== uid); rerender(); }
    else if (act === 'addown') {
      const r = newRow('Ovr'); S.rows.push(r); rerender();
      const row = document.querySelector('#picker [data-uid="' + r.uid + '"]');
      if (row) { row.scrollIntoView({ block: 'center' }); row.classList.add('flash'); row.querySelector('[data-act=cname]').focus(); }
    }
  });
  $('#clearCourses').addEventListener('click', () => { if (S.rows.length && !confirm('Ta bort alla kurser i listan?')) return; S.rows = []; save(); renderCourses(); renderResult(); });
  $('#presetButtons').innerHTML = Object.entries(D.PRESETS).map(([k, p]) => '<button class="b" data-preset="' + k + '" title="' + esc(p.name) + '">' + k + '</button>').join('');
  $('#presetButtons').addEventListener('click', e => {
    const k = e.target.dataset.preset; if (!k) return;
    if (S.rows.length && !confirm('Ersätta din nuvarande lista med ett typiskt upplägg för ' + D.PRESETS[k].name + '?')) return;
    const p = D.PRESETS[k];
    S.examType = p.exam; $('#examType').value = p.exam;
    S.rows = p.courses.map(x => Array.isArray(x) ? (x[0] === 'Ovr' ? newRow('Ovr', { name: x[1], p: x[2] }) : newRow(x[0], { lang: x[1] })) : newRow(x));
    save(); renderCourses(); renderResult();
  });

  // ---------------- Direkt-läge ----------------
  function renderTokenChecks() {
    $('#tokenChecks').innerHTML = Object.entries(M.REQ).map(([t, r]) => '<label class="small"><input type="checkbox" data-token="' + t + '"' + (S.direct.tokens.includes(t) ? ' checked' : '') + '> ' + esc(r.label) + '</label>').join('') +
      '<label class="small"><input type="checkbox" data-token="SvEnGrund"' + (S.direct.tokens.includes('SvEnGrund') ? ' checked' : '') + '> Svenska 2 + 3 och Engelska 6 (för yrkesexamen)</label>';
  }
  $('#tokenChecks').addEventListener('change', e => {
    const t = e.target.dataset.token; if (!t) return;
    S.direct.tokens = S.direct.tokens.filter(x => x !== t); if (e.target.checked) S.direct.tokens.push(t);
    save(); renderResult();
  });
  [['#dJt', 'jt'], ['#dMp', 'mp'], ['#dJt2', 'jt2']].forEach(([sel, k]) => {
    $(sel).value = S.direct[k];
    $(sel).addEventListener('input', e => { S.direct[k] = e.target.value; save(); renderResult(); });
  });

  // ---------------- Generella inställningar ----------------
  $('#mode').value = S.mode; $('#examType').value = S.examType; $('#hp').value = S.hp;
  $('#mode').addEventListener('change', e => { S.mode = e.target.value; save(); applyMode(); renderResult(); });
  $('#examType').addEventListener('change', e => { S.examType = e.target.value; save(); renderResult(); });
  $('#hp').addEventListener('input', e => { S.hp = e.target.value; save(); renderResult(); });
  function applyMode() { $('#kursMode').classList.toggle('hidden', S.mode !== 'kurser'); $('#direktMode').classList.toggle('hidden', S.mode !== 'direkt'); }

  const hasKompl = () => S.mode === 'kurser' ? gradedRows().some(r => r.kompl) : num(S.direct.jt2) !== null;
  const myHP = () => { const h = num(S.hp); return h === null ? null : Math.max(0, Math.min(2, h)); };

  // ---------------- Beräkning per program ----------------
  /** Returnerar {eligibleBI, eligibleBII, mvBI, mvBII, evBI, evBII, missing, grund} för ett program. */
  function evalProgram(p) {
    const ck = (p.krav || []).join(',');
    if (!evalCache.has(ck)) evalCache.set(ck, evalProgramRaw(p));
    return evalCache.get(ck);
  }
  function evalProgramRaw(p) {
    const krav = p.krav || [];
    if (S.mode === 'direkt') {
      const has = new Set(S.direct.tokens);
      const missing = krav.filter(t => M.REQ[t] && !has.has(t)).map(t => ({ token: t, req: M.REQ[t], res: { ok: false, missing: M.REQ[t].alts[0], missingPoints: M.REQ[t].alts[0].reduce((s, id) => s + M.COURSE[id].p, 0) } }));
      const grund = S.examType === 'hf' ? { ok: true, missing: [] } : S.examType === 'none' ? { ok: false, noExam: true, missing: [] }
        : has.has('SvEnGrund') ? { ok: true, missing: [] } : { ok: false, missing: M.YRKES_GRUND.map(g => ({ label: g.label, courses: g.alts[0], points: g.alts[0].reduce((s, id) => s + M.COURSE[id].p, 0) })) };
      const jt = num(S.direct.jt), mp = Math.min(2.5, num(S.direct.mp) || 0), jt2 = num(S.direct.jt2);
      const elig = grund.ok && !missing.length;
      return { eligibleBI: elig, eligibleBII: elig, mvBI: jt === null ? null : M.round2(jt + mp), mvBII: jt2 === null ? null : M.round2(jt2 + mp), missing, grund, direct: true };
    }
    const rows = gradedRows();
    const opts = { examType: S.examType };
    const evBII = M.evaluate(rows, krav, Object.assign({ group: 'BII' }, opts));
    const evBI = hasKompl() ? M.evaluate(rows, krav, Object.assign({ group: 'BI' }, opts)) : evBII;
    return { eligibleBI: evBI.eligible, eligibleBII: evBII.eligible, mvBI: evBI.meritvarde, mvBII: evBII.meritvarde, evBI, evBII, missing: evBII.missing, grund: evBII.grund, missingBI: evBI.missing };
  }

  function classifyProgram(p) {
    const e = evalProgram(p);
    const near = { betyg: Number(S.filter.nearB) || 1, hp: Number(S.filter.nearH) || 0.1 };
    if (!e.eligibleBII) return { e, cls: { status: 'inelig', comps: [] } };
    const mine = {
      BI: e.eligibleBI ? e.mvBI : null,
      BII: hasKompl() && e.mvBII !== null ? e.mvBII : null,
      HP: myHP(),
    };
    return { e, cls: M.classify(p, mine, near) };
  }

  // ---------------- Resultatruta (flik 1) ----------------
  function renderResult() {
    const k = $('#kpis'); let html = '', steps = '';
    $('#grundBox').innerHTML = '';
    if (S.mode === 'direkt') {
      const jt = num(S.direct.jt), mp = Math.min(2.5, num(S.direct.mp) || 0);
      html += kpi(fmt(jt), 'Jämförelsetal') + kpi(fmt(mp, 1), 'Meritpoäng') + kpi(jt === null ? '–' : fmt(M.round2(jt + mp)), 'Meritvärde (max 22,50)');
      if (num(S.direct.jt2) !== null) html += kpi(fmt(M.round2(num(S.direct.jt2) + mp)), 'Meritvärde med kompletteringar (BII)');
      steps = 'Meritvärde = jämförelsetal + meritpoäng = ' + fmt(jt) + ' + ' + fmt(mp, 1) + ' = ' + (jt === null ? '–' : fmt(M.round2(jt + mp)));
    } else {
      const rows = gradedRows();
      const ev = M.evaluate(rows, [], { examType: S.examType, group: 'BII' });
      const evBI = hasKompl() ? M.evaluate(rows, [], { examType: S.examType, group: 'BI' }) : null;
      html += kpi(fmt(ev.jamforelsetal), 'Jämförelsetal (max 20,00)') + kpi(fmt(ev.merit.total, 1), 'Meritpoäng (max 2,5)') +
        kpi(fmt(ev.meritvarde), 'Meritvärde (max 22,50)' + (evBI ? ' – med kompletteringar (BII)' : ''));
      if (evBI) html += kpi(fmt(evBI.meritvarde), 'Meritvärde utan kompletteringar (BI)');
      html += kpi(myHP() === null ? '–' : fmt(myHP()), 'Högskoleprov (HP)');
      // steg-för-steg
      const lines = ev.included.map(r => {
        const name = (r.name || (M.COURSE[r.id] || {}).name || r.id) + (r.lang ? ' (' + r.lang + ')' : '');
        if (M.isSiffer(r.grade)) return (name.padEnd(34).slice(0, 34)) + ' ' + r.grade.padEnd(3) + ' (1–5)  ' + r.grade + ' × ' + String(r.p).padStart(3) + ' = ' + String(Number(r.grade) * r.p).padStart(6);
        return (name.padEnd(34).slice(0, 34)) + ' ' + String(r.grade).padEnd(3) + ' ' + String(M.GRADE_VALUE[r.grade]).replace('.', ',').padStart(4) + ' × ' + String(r.p).padStart(3) + ' = ' + String(M.GRADE_VALUE[r.grade] * r.p).replace('.', ',').padStart(6);
      });
      const skipped = rows.filter(r => !ev.included.includes(r));
      const sf = ev.jt.siffer;
      steps = (lines.join('\n') || '(inga kurser med betyg)') +
        (sf ? '\n\nSifferbetyg: medelbetyg ' + fmt(sf.avg) + ' (av 5) → ' + fmt(sf.jt) + ' på skalan 0–20 enligt UHR:s tabell (UHRFS 2013:1, bilaga 4).\nDet värdet räknas för de ' + sf.points + ' poängen med sifferbetyg. Sifferbetyg ger inga meritpoäng.' : '') +
        '\n' + '-'.repeat(66) + '\nSumma betygsvärden ' + fmt(ev.jt.sum, 1) + ' / ' + ev.jt.points + ' poäng = jämförelsetal ' + fmt(ev.jamforelsetal) +
        '\n\nMeritpoäng (utan programkrav):' + (ev.merit.items.length ? ev.merit.items.map(i => '\n  + ' + fmt(i.pts, 1) + '  ' + i.area + ': ' + i.text).join('') : ' inga') +
        (ev.merit.mathRaw > 1.5 ? '\n  (matematik begränsad till 1,5)' : '') + (ev.merit.mlRaw > 1.5 ? '\n  (moderna språk begränsade till 1,5)' : '') +
        (ev.merit.raw > 2.5 ? '\n  (totalt begränsat till 2,5)' : '') +
        '\n\nMeritvärde = ' + fmt(ev.jamforelsetal) + ' + ' + fmt(ev.merit.total, 1) + ' = ' + fmt(ev.meritvarde) +
        (skipped.length ? '\n\nRäknas inte: ' + skipped.map(r => (r.name || r.id) + (M.COURSE[r.id] && M.COURSE[r.id].ga ? ' (gymnasiearbetet)' : r.utokad ? (M.PASSED(r.grade) && /^(En7|Ma[2-5]|MaSpec|ML)/.test(r.id) ? ' (utökad meritkurs – utelämnad eftersom den inte höjer meritvärdet, du får bästa kombinationen)' : ' (utökad kurs som inte krävs och inte ger meritpoäng)') : r.kompl && !r.origGrade ? ' (komplettering – bara i BII)' : '')).join(', ') : '') +
        '\n\nObs: Kurser som krävs för behörighet till ett visst program ger inte meritpoäng där – därför kan meritvärdet bli lägre för vissa program. Se per program under "Dina chanser".';
      const g = ev.grund;
      if (!g.ok) $('#grundBox').innerHTML = '<div class="plan" style="margin-top:12px"><b>Du saknar grundläggande behörighet.</b> ' + (g.noExam ? 'Du behöver en gymnasieexamen (eller motsvarande). Prata med din SYV – du kan ofta läsa in det som fattas på Komvux eller folkhögskola.' : 'Med yrkesexamen behöver du även: ' + g.missing.map(m => esc(m.label)).join(', ') + '. Läs in dem på <b>Komvux i din hemkommun</b> (avgiftsfritt). Du hamnar då ändå i urvalsgrupp BI.') + '</div>';
    }
    k.innerHTML = html; $('#calcSteps').textContent = steps;
    mvFeedback();
    if (!$('#tab-chanser').classList.contains('hidden')) renderPrograms();
    if (!$('#tab-plan').classList.contains('hidden')) renderPlan();
  }
  const kpi = (v, l) => '<div class="kpi"><div class="v">' + v + '</div><div class="l">' + esc(l) + '</div></div>';

  // ---------------- Programlista (flik 2) ----------------
  const STATUS = {
    in: ['Kommer in', 'st-in', 'Ditt värde nådde gränsen förra gången'],
    near: ['Nästan', 'st-near', 'Strax under gränsen'],
    out: ['Inte i nuläget', 'st-out', 'Långt under gränsen'],
    inelig: ['Saknar behörighet', 'st-inelig', 'Kurser fattas – se planen'],
    nodata: ['Ingen gräns', 'st-nodata', 'Ingen jämförbar antagningspoäng'],
  };
  const ORDER = { in: 0, near: 1, out: 2, inelig: 3, nodata: 4 };

  function renderPrograms() {
    const cats = [...new Set(S.programs.map(p => p.kategori || 'Importerade'))];
    const catSel = $('#cat'); const cur = S.filter.cat;
    catSel.innerHTML = '<option value="">Alla</option>' + cats.map(c => '<option' + (c === cur ? ' selected' : '') + '>' + esc(c) + '</option>').join('');
    const qs = SR.expand(S.filter.q).map(x => SR.plain(x)).filter(Boolean);
    let list = S.programs.filter(p => (!S.filter.cat || (p.kategori || 'Importerade') === S.filter.cat) &&
      (!qs.length || qs.some(x => { const t = SR.plain([p.namn, p.larosate, p.ort, p.kod].join(' ')); return x.split(' ').every(w => t.includes(w)); })))
      .map(p => Object.assign({ p }, classifyProgram(p)));
    const counts = { in: 0, near: 0, out: 0, inelig: 0, nodata: 0 };
    list.forEach(x => counts[x.cls.status]++);
    $('#statusChips').innerHTML = '<button class="chip" data-st="" aria-pressed="' + (!S.filter.status) + '">Alla (' + list.length + ')</button>' +
      Object.keys(STATUS).filter(s => counts[s]).map(s => '<button class="chip ' + STATUS[s][1] + '" data-st="' + s + '" aria-pressed="' + (S.filter.status === s) + '">' + STATUS[s][0] + ' (' + counts[s] + ')</button>').join('');
    if (S.filter.status) list = list.filter(x => x.cls.status === S.filter.status);
    const cutNum = p => { const c = M.parseCutoff(p.BI); return c ? (c.all ? 0 : c.value) : -1; };
    list.sort((a, b) => {
      if (S.filter.sort === 'namn') return a.p.namn.localeCompare(b.p.namn, 'sv') || a.p.larosate.localeCompare(b.p.larosate, 'sv');
      if (S.filter.sort === 'poang') return cutNum(b.p) - cutNum(a.p);
      const d = ORDER[a.cls.status] - ORDER[b.cls.status]; if (d) return d;
      const ma = a.cls.best ? (a.cls.best.margin === Infinity ? 99 : a.cls.best.margin / (a.cls.best.scale || 1)) : -99;
      const mb = b.cls.best ? (b.cls.best.margin === Infinity ? 99 : b.cls.best.margin / (b.cls.best.scale || 1)) : -99;
      if (a.cls.status === 'inelig') return (missingPoints(a.e) - missingPoints(b.e)) || cutNum(b.p) - cutNum(a.p);
      return mb - ma;
    });
    const terms = [...new Set(S.programs.map(p => p.termin).filter(Boolean))].join(', ');
    $('#compareNote').innerHTML = 'Jämförs med antagningspoäng från <b>' + esc(terms || 'okänd termin') + '</b> (historiska siffror). ' +
      (S.mode === 'kurser' ? 'Ditt meritvärde räknas om per program, eftersom kurser som krävs inte ger meritpoäng.' : '') +
      (hasKompl() ? ' Du har kompletteringar: du konkurrerar i BI med ditt ursprungliga och i BII med ditt nya meritvärde.' : '');
    const more = list.length - listLimit;
    $('#programList').innerHTML = (list.slice(0, listLimit).map(renderProgramCard).join('') || '<div class="card muted">Inga program matchar. Testa ett annat ord – eller välj ditt mål under 🎯 Mitt mål, där vi föreslår närmaste alternativ.</div>') +
      (more > 0 ? '<div class="row" style="justify-content:center;margin:10px 0"><button class="b primary" id="showMore">Visa ' + Math.min(100, more) + ' till (' + more.toLocaleString('sv') + ' kvar)</button></div>' : '');
  }
  let listLimit = 60;
  $('#programList').addEventListener('click', e => { if (e.target.id === 'showMore') { listLimit += 100; renderPrograms(); } });
  const missingPoints = e => (e.missing || []).reduce((s, m) => s + (m.res.missingPoints || 0), 0) + ((e.grund && e.grund.missing) || []).reduce((s, m) => s + (m.points || 0), 0) + (e.grund && e.grund.noExam ? 1000 : 0);

  function cutTxt(v) { const c = M.parseCutoff(v); return !c ? '–' : c.all ? '<span title="Alla behöriga sökande antogs">alla antogs*</span>' : fmt(c.value); }

  function renderProgramCard(x) {
    const { p, e, cls } = x; const st = STATUS[cls.status];
    const myLine = [];
    if (e.mvBI !== null && e.eligibleBI) myLine.push('Ditt meritvärde' + (hasKompl() ? ' BI' : '') + ': <b>' + fmt(e.mvBI) + '</b>');
    if (hasKompl() && e.mvBII !== null) myLine.push('BII: <b>' + fmt(e.mvBII) + '</b>');
    if (myHP() !== null) myLine.push('Ditt HP: <b>' + fmt(myHP()) + '</b>');
    let gapTxt = '';
    if (cls.best && cls.status !== 'in' && cls.best.margin !== Infinity) gapTxt = '<span class="' + st[1] + ' badge">' + fmt(-cls.best.margin) + ' under gränsen (' + cls.best.group + (cls.best.fallback ? ', jämfört med BI-gränsen' : '') + ')</span>';
    if (cls.status === 'in' && cls.best) gapTxt = '<span class="st-in badge">' + (cls.best.margin === Infinity ? 'alla behöriga antogs' : cls.best.margin === 0 ? 'precis på gränsen' : '+' + fmt(cls.best.margin) + ' över gränsen') + ' (' + cls.best.group + (cls.best.fallback ? ', jämfört med BI-gränsen' : '') + ')</span>';
    const kravTxt = ((p.krav && p.krav.length) ? p.krav.map(t => M.REQ[t] ? M.REQ[t].label : t).join(', ') : (p.kravOkand ? '<span class="warn">okänt – vi räknar bara med grundläggande behörighet. Kolla kraven på antagning.se och fyll i dem under 📊 Statistik</span>' : 'endast grundläggande behörighet')) +
      (p.kravGissad ? ' <span class="tag">uppskattat utifrån programtypen</span>' : '') +
      (p.kravLive && p.kravLive.parsed && !S.kravEdits[p.kod] ? ' <span class="tag live-tag" title="Behörighetsmodell ' + esc(p.kravLive.model) + ' i Skolverkets databas Susa-navet">✓ Kontrollerat ' + esc(relTime(p.kravLive.checked)) + ' · gäller ' + esc(p.kravLive.term) + '</span>' : '') +
      (p.kravLive && !p.kravLive.parsed && p.kravLive.text && !S.kravEdits[p.kod] ? '<br><span class="small muted">Lärosätets text (' + esc(p.kravLive.term) + ', via Skolverket): ”' + esc(p.kravLive.text) + '”</span>' : '');
    return '<details class="prog ' + cls.status + '"><summary>' +
      '<div><div class="t">' + esc(p.namn) + '</div><div class="meta">' + esc(p.larosate) + ' · ' + esc(p.ort || '') + ' · ' + esc(p.kod) + '</div>' +
      '<div class="nums" style="margin-top:4px"><span>Antagningspoäng ' + esc(p.termin || '') + ': BI ' + cutTxt(p.BI) + (p.BII ? ' · BII ' + cutTxt(p.BII) : '') + ' · HP ' + cutTxt(p.HP) + '</span>' + (myLine.length ? '<span>' + myLine.join(' · ') + '</span>' : '') + '</div></div>' +
      '<div style="text-align:right"><span class="badge ' + st[1] + '">' + st[0] + '</span><div style="margin-top:6px">' + gapTxt + '</div></div>' +
      '</summary><div class="body">' +
      '<p class="small"><b>Särskild behörighet:</b> ' + kravTxt + '. <span class="muted">' + esc(p.not || '') + '</span><br><span class="muted">Källa: ' + esc(p.kalla || 'importerad') + '. Kontrollera aktuella krav på <a href="https://www.antagning.se/" target="_blank" rel="noopener">antagning.se</a>.</span></p>' +
      programDetails(p, e, cls) + '</div></details>';
  }

  function programDetails(p, e, cls) {
    let h = '';
    if (!e.direct && e.evBII) {
      const ev = e.evBII;
      h += '<p class="small"><b>Ditt meritvärde för just det här programmet:</b> jämförelsetal ' + fmt(ev.jamforelsetal) + ' + meritpoäng ' + fmt(ev.merit.total, 1) + ' = <b>' + fmt(ev.meritvarde) + '</b>' +
        (ev.merit.items.length ? ' <span class="muted">(' + ev.merit.items.map(i => esc(i.text) + ' ' + fmt(i.pts, 1)).join(', ') + ')</span>' : '') +
        (ev.excl.mathLvl ? '<br><span class="muted">Matematik upp till nivå ' + ev.excl.mathLvl + ' krävs här och ger därför inga meritpoäng.</span>' : '') + '</p>';
    }
    if (cls.status === 'inelig') h += planHTML(p, e);
    else if (cls.status === 'near' || cls.status === 'out') h += tipsHTML(p, e, cls);
    else if (cls.status === 'in') h += '<div class="ok small"><b>Bra läge!</b> Med samma konkurrens som ' + esc(p.termin || 'förra omgången') + ' hade du kommit in. Gränserna ändras varje år – sök gärna flera alternativ och prioritera i den ordning du helst vill gå.</div>';
    else h += '<p class="small muted">Programmet saknar en jämförbar antagningspoäng för dina urvalsgrupper.</p>';
    return h;
  }

  // ---------- Behörighetsplan ----------
  const passed = id => gradedRows().some(r => r.id === id && M.PASSED(r.grade));
  const passedRe = re => gradedRows().some(r => re.test(r.id) && M.PASSED(r.grade));
  /** Lägger till förkunskapskurser som också saknas. Returnerar {uniq, prereqAdded}. */
  function withPrereqs(ids) {
    const missCourses = ids.slice();
    const PRE = { Bi2: () => passed('Bi1') ? null : 'Bi1', Ke2: () => passed('Ke1') ? null : 'Ke1', Fy2: () => passedRe(/^Fy1(a|b2)$/) ? null : 'Fy1a',
      Ma5: () => passed('Ma4') ? null : 'Ma4', Ma4: () => passed('Ma3c') ? null : 'Ma3c', Ma3c: () => passedRe(/^Ma2/) ? null : 'Ma2c', Ma3b: () => passedRe(/^Ma2/) ? null : 'Ma2b',
      Ma2a: () => passedRe(/^Ma1/) ? null : 'Ma1a', Ma2b: () => passedRe(/^Ma1/) ? null : 'Ma1b', Ma2c: () => passedRe(/^Ma1/) ? null : 'Ma1c',
      Sv3: () => passed('Sv2') || passed('Sva2') ? null : 'Sv2', Sv2: () => passed('Sv1') || passed('Sva1') ? null : 'Sv1', En6: () => passed('En5') ? null : 'En5' };
    const prereqAdded = [];
    const queue = missCourses.slice();
    while (queue.length) {
      const id = queue.shift(); const f = PRE[id]; const pre = f && f();
      if (pre && !missCourses.includes(pre)) { missCourses.unshift(pre); prereqAdded.push(pre); queue.push(pre); }
    }
    return { uniq: [...new Set(missCourses)], prereqAdded };
  }
  function planHTML(p, e) {
    const items = []; const missCourses = [];
    if (e.grund && !e.grund.ok) {
      if (e.grund.noExam) items.push('<li><b>Grundläggande behörighet:</b> du behöver en gymnasieexamen eller motsvarande. Prata med en SYV – oftast läser du in det som fattas på <b>Komvux</b> eller går en <b>allmän kurs på folkhögskola</b>.</li>');
      else e.grund.missing.forEach(m => { items.push('<li><b>Grundläggande behörighet:</b> ' + esc(m.label) + '</li>'); m.courses.forEach(id => missCourses.push(id)); });
    }
    (e.missing || []).forEach(m => {
      const miss = m.res.missing || [];
      miss.forEach(id => missCourses.push(id));
      items.push('<li><b>' + esc(m.req.label) + '</b> – läs ' + miss.map(id => esc(M.COURSE[id].name) + ' (' + M.COURSE[id].p + ' p)').join(' + ') + (m.req.alts.length > 1 ? ' <span class="muted">(kortaste vägen av ' + m.req.alts.length + ' alternativ)</span>' : '') + '</li>');
    });
    // Lägg till förkunskapskurser som också saknas (t.ex. Bi1 före Bi2, Ma3c före Ma4)
    const { uniq, prereqAdded } = withPrereqs(missCourses);
    const pts = uniq.reduce((s, id) => s + M.COURSE[id].p, 0);
    const weeks = Math.ceil(pts / 20);
    const failed = gradedRows().filter(r => M.FAILED(r.grade) && uniq.includes(r.id));
    const natSci = uniq.some(id => /^(Ma[3-5]|Fy|Ke|Bi)/.test(id));
    const many = uniq.length >= 3 || (e.grund && e.grund.noExam);
    const chain = [];
    if (prereqAdded.length) chain.push('För att få läsa kurserna behöver du först ' + prereqAdded.map(id => M.COURSE[id].name).join(', ') + ' – de är medräknade nedan.');
    if (uniq.includes('Ma3c') && passedRe(/^Ma2[ab]$/) && !passed('Ma2c')) chain.push('Matematik 3c bygger på 2c – med 2a/2b kan Komvux kräva att du läser 2c (eller en överbryggande kurs) först.');

    let h = '<div class="plan"><b>Din behörighetsplan</b><br><span class="small">Det här saknas för att du ska bli behörig:</span><ul class="small" style="margin:6px 0 6px 18px;padding:0">' + items.join('') + '</ul>';
    if (chain.length) h += '<p class="small"><b>Tänk på förkunskaperna:</b> ' + chain.join(' ') + '</p>';
    h += '<b class="small">Så kan du läsa in det</b><ol class="small">';
    if (failed.length) h += '<li><b>Prövning</b> – du har F i ' + failed.map(r => esc(r.name || r.id)).join(', ') + '. Du kan göra en prövning (på din gymnasieskola medan du går där, annars på Komvux) i stället för att läsa om hela kursen.</li>';
    if (uniq.length) h += '<li><b>Komvux i din hemkommun</b> (avgiftsfritt, rätt att läsa för behörighet): ' + uniq.map(id => esc(M.COURSE[id].name)).join(', ') + ' – totalt ' + pts + ' poäng, ungefär ' + weeks + ' veckor på heltid (≈ 20 poäng/vecka) eller dubbelt så lång tid på halvfart. Ofta finns distanskurser. Sök via din kommuns vuxenutbildning.</li>';
    if (natSci) h += '<li><b>Tekniskt eller naturvetenskapligt basår</b> på en högskola (ett år) – ger behörighet i matematik, fysik, kemi och biologi och leder ofta till en garanterad plats på ett ingenjörs- eller naturvetenskapligt program. Ger behörighet men inte meritvärde. Bra om du saknar flera NO-kurser.</li>';
    if (many) h += '<li><b>Folkhögskola – allmän kurs</b> – ger behörighet och du söker sedan i urvalsgrupp BF (eget meritvärde, oberoende av dina gymnasiebetyg). Ta 1–3 år beroende på vad som fattas.</li>';
    h += '<li><b>Därefter:</b> med kurser kompletterade för särskild behörighet söker du i urvalsgrupp <b>BII</b>. Skriv gärna <b>högskoleprovet</b> också – det ger ingen behörighet, men en extra chans i urvalsgrupp HP när du väl är behörig' + (M.parseCutoff(p.HP) && !M.parseCutoff(p.HP).all ? ' (HP-gräns ' + esc(p.termin) + ': ' + fmt(M.parseCutoff(p.HP).value) + ')' : '') + '.</li>';
    h += '<li>Osäker på vägen? Boka tid med en <b>studie- och yrkesvägledare</b> på din skola eller på Komvux.</li></ol>';
    // Hur ser det ut när behörigheten är klar?
    if (!e.direct && uniq.length && S.examType !== 'none') {
      const sim = gradedRows().concat(uniq.map(id => newRow(id, { grade: 'C', kompl: true, utokad: true })));
      const ev = M.evaluate(sim, p.krav || [], { examType: S.examType, group: 'BII' });
      if (ev.eligible) {
        const c = M.parseCutoff(p.BII) || M.parseCutoff(p.BI);
        h += '<p class="small"><b>Räkneexempel:</b> om du läser in kurserna med betyget C blir ditt meritvärde här ungefär <b>' + fmt(ev.meritvarde) + '</b> i BII' + (c ? (c.all ? ' – förra gången antogs alla behöriga.' : ' jämfört med gränsen ' + fmt(c.value) + (M.parseCutoff(p.BII) ? ' (BII)' : ' (BI, som riktvärde)') + '.') : '.') + '</p>';
      }
    }
    return h + '</div>';
  }

  // ---------- Tips när man är behörig men under gränsen ----------
  function tipsHTML(p, e, cls) {
    const tips = [];
    if (!e.direct && e.evBII) {
      const ev = e.evBII; const left = M.round2(2.5 - ev.merit.total);
      const rows = gradedRows(); const has = id => rows.some(r => r.id === id && M.PASSED(r.grade));
      const sugg = [];
      if (left > 0) {
        if (!has('En7') && !ev.excl.ids.has('En7')) sugg.push('Engelska 7 (+1,0)');
        const nextMath = [[2, 'Ma2c', 0.5], [3, 'Ma3c', 0.5], [4, 'Ma4', 0.5], [5, 'Ma5', 1.0]].find(([lvl, id]) => lvl > ev.excl.mathLvl && !rows.some(r => M.COURSE[r.id] && M.COURSE[r.id].math === lvl && M.PASSED(r.grade)));
        if (nextMath && ev.merit.math < 1.5) sugg.push(M.COURSE[nextMath[1]].name.replace(/[bc]$/, '') + ' (+' + fmt(Math.min(nextMath[2], 1.5 - ev.merit.math), 1) + ')');
        if (ev.merit.ml < 1.5) sugg.push('nästa steg i moderna språk (+0,5–1,0)');
      }
      if (sugg.length) tips.push('<li><b>Meritkurser</b> på Komvux: ' + sugg.join(', ') + '. Du har ' + fmt(left, 1) + ' meritpoäng kvar till taket 2,5. Med nya kurser söker du i BII (och i BI med ditt gamla värde).</li>');
      // Höja betyg
      const low = rows.filter(r => !r.utokad && ['D', 'E', 'F', 'G', 'IG', '1', '2', '3'].includes(String(r.grade)) && !(M.COURSE[r.id] || {}).ga).sort((a, b) => b.p - a.p).slice(0, 3);
      if (low.length) {
        const tot = ev.jt.points || 1;
        const gain = low.reduce((s, r) => s + (17.5 - M.GRADE_VALUE[r.grade]) * r.p, 0) / tot;
        tips.push('<li><b>Höj betyg</b> genom att läsa om kurser på Komvux eller göra prövning, t.ex. ' + low.map(r => esc(r.name || r.id) + ' (' + r.grade + ')').join(', ') + '. Höjs de till B ökar jämförelsetalet med ca ' + fmt(gain) + '.</li>');
      }
    }
    if (e.direct) tips.push('<li><b>Meritkurser och högre betyg</b> på Komvux: Engelska 7 (+1,0), matematik- och språkkurser (+0,5–1,0) – upp till 2,5 meritpoäng totalt – eller läs om kurser med låga betyg. Byt till kurs-för-kurs-läget för exakta förslag.</li>');
    const hpCut = M.parseCutoff(p.HP);
    if (hpCut && !hpCut.all) tips.push('<li><b>Högskoleprovet</b> – gränsen i HP var ' + fmt(hpCut.value) + (myHP() !== null ? ' (du har ' + fmt(myHP()) + ')' : '') + '. Provet ger en egen chans parallellt med betygen.</li>');
    tips.push('<li>Sök även liknande program på <b>andra orter</b> – gränserna skiljer sig mycket (sortera på "Antagningspoäng" och sök på programnamnet).</li>');
    if (cls.status === 'near') tips.push('<li>Du ligger nära: gränserna varierar mellan år, så det kan vara värt att söka ändå – sätt programmet högt men ha säkrare alternativ längre ner.</li>');
    return '<div class="tip small"><b>Så kan du öka dina chanser</b><ul style="margin:6px 0 0 18px;padding:0">' + tips.join('') + '</ul></div>';
  }

  // ---------- Filter-händelser ----------
  $('#q').value = S.filter.q; $('#sort').value = S.filter.sort; $('#nearB').value = S.filter.nearB; $('#nearH').value = S.filter.nearH;
  // Filterändringar påverkar inte meritvärdet → spara utan att tömma beräkningscachen.
  const saveFilter = () => { try { const o = JSON.parse(localStorage.getItem(KEY) || '{}'); o.filter = S.filter; localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) { /* */ } };
  let qTimer;
  $('#q').addEventListener('input', e => { S.filter.q = e.target.value; listLimit = 60; saveFilter(); clearTimeout(qTimer); qTimer = setTimeout(renderPrograms, 180); });
  $('#cat').addEventListener('change', e => { S.filter.cat = e.target.value; listLimit = 60; saveFilter(); renderPrograms(); });
  $('#sort').addEventListener('change', e => { S.filter.sort = e.target.value; saveFilter(); renderPrograms(); });
  $('#nearB').addEventListener('input', e => { S.filter.nearB = e.target.value; saveFilter(); renderPrograms(); });
  $('#nearH').addEventListener('input', e => { S.filter.nearH = e.target.value; saveFilter(); renderPrograms(); });
  $('#statusChips').addEventListener('click', e => { const c = e.target.closest('[data-st]'); if (!c) return; S.filter.status = c.dataset.st; listLimit = 60; saveFilter(); renderPrograms(); });
  $('#otherPaths').innerHTML = D.OTHER_PATHS.map(o => '<h3>' + esc(o.namn) + '</h3><p class="small">' + esc(o.text) + ' <a href="' + o.lank + '" target="_blank" rel="noopener">' + esc(o.lanktext) + '</a></p>').join('');

  // ---------------- Statistik & import (flik 3) ----------------
  function renderStats() {
    const terms = {}; S.programs.forEach(p => { terms[p.termin || 'okänd'] = (terms[p.termin || 'okänd'] || 0) + 1; });
    const ex = S.programs.filter(p => p.exempel).length, uhr = S.programs.filter(p => p.uhr).length, gis = S.programs.filter(p => p.kravGissad).length;
    $('#statInfo').innerHTML = '<p><b>' + S.programs.length.toLocaleString('sv') + ' utbildningar.</b> Antagningsomgångar: ' + Object.entries(terms).map(([t, n]) => '<b>' + esc(t) + '</b> (' + n + ')').join(', ') + '.</p>' +
      '<p class="small muted">Alla program (utom master/magister) med antagningspoäng från UHR:s antagningsstatistik, <b>höstterminen 2026, urval 2</b> (BI, BII och HP), hämtade 3 december 2026. ' + ex + ' exempelprogram har handinlagda behörighetskrav (siffrorna uppdaterade till HT 2026 där programmet fanns kvar). ' +
      'För ' + gis + ' program är kraven <b>uppskattade utifrån programtypen</b> och för ' + (uhr - gis) + ' okända – fyll i dem nedan om du vet dem, och kontrollera alltid på antagning.se.</p>';
    const q = nl($('#statQ').value); const shown = q ? S.programs.filter(p => nl(p.namn + ' ' + p.larosate + ' ' + p.ort + ' ' + p.kod).includes(q)) : S.programs.filter(p => p.exempel || !p.uhr);
    $('#statCount').textContent = (q ? shown.length + ' träffar' : 'Visar exempel och egna importer – sök för att se alla') + (shown.length > 200 ? ' (de första 200 visas)' : '');
    $('#progTable tbody').innerHTML = shown.slice(0, 200).map(p => '<tr data-kod="' + esc(p.kod) + '"><td class="small">' + esc(p.kod) + '</td><td>' + esc(p.namn) + '</td><td class="small">' + esc(p.larosate) + '</td><td class="small">' + esc(p.termin) + '</td>' +
      '<td class="num">' + esc(p.BI || '–') + '</td><td class="num">' + esc(p.BII || '–') + '</td><td class="num">' + esc(p.HP || '–') + '</td>' +
      '<td><input data-krav="1" value="' + esc((p.krav || []).join(' ')) + '" placeholder="' + (p.kravOkand ? 'okänt' : 'bara grundläggande') + '" title="' + (p.kravGissad ? 'Uppskattat utifrån programtypen' : '') + '"></td><td><button class="link" data-rm="1" title="Ta bort">✕</button></td></tr>').join('');
    $('#tokenList').innerHTML = Object.keys(M.REQ).map(t => '<code title="' + esc(M.REQ[t].label) + '">' + t + '</code>').join(' ');
    renderBanner();
  }
  $('#progTable').addEventListener('change', e => {
    if (!e.target.dataset.krav) return;
    const kod = e.target.closest('tr').dataset.kod;
    const toks = parseKrav(e.target.value);
    S.kravEdits[kod] = toks.ok; rebuildPrograms(); save();
    if (toks.bad.length) alert('Okända koder ignorerades: ' + toks.bad.join(', '));
    e.target.value = toks.ok.join(' ');
  });
  $('#progTable').addEventListener('click', e => {
    if (!e.target.dataset.rm) return;
    S.removedKods.push(e.target.closest('tr').dataset.kod); rebuildPrograms(); save(); renderStats();
  });
  $('#statQ').addEventListener('input', () => renderStats());
  $('#resetData').addEventListener('click', () => { if (!confirm('Ta bort dina importer och ändringar och gå tillbaka till UHR-datan (HT 2026)?')) return; S.userPrograms = []; S.kravEdits = {}; S.removedKods = []; rebuildPrograms(); save(); renderStats(); });
  $('#exportCsv').addEventListener('click', () => {
    const head = ['Anmälningskod', 'Utbildning', 'Lärosäte', 'Ort', 'Termin', 'BI', 'BII', 'HP', 'Krav'];
    const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const csv = '﻿' + head.join(';') + '\n' + S.programs.map(p => [p.kod, p.namn, p.larosate, p.ort, p.termin, p.BI, p.BII, p.HP, (p.krav || []).join(' ')].map(q).join(';')).join('\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); a.download = 'antagningsstatistik.csv'; a.click();
  });

  function parseKrav(s) {
    const map = {}; Object.keys(M.REQ).forEach(k => { map[k.toLowerCase()] = k; });
    const alias = { 'ma2a': 'Ma2', 'ma2b': 'Ma2', 'ma2c': 'Ma2', 'fy1a': 'Fy1', 'sh1a1': 'Sh1b', 'hi1a1': 'Hi1b', 'nk1a1': 'Nk1b', 'sva3': 'Sv3', 'eng6': 'En6', 'en 6': 'En6', 'eng7': 'En7' };
    const ok = [], bad = [];
    String(s || '').split(/[\s,;+/]+/).filter(Boolean).forEach(t => {
      const k = map[t.toLowerCase()] || alias[t.toLowerCase()];
      if (k) { if (!ok.includes(k)) ok.push(k); } else bad.push(t);
    });
    return { ok, bad };
  }

  // ---------- CSV/text-import ----------
  function splitCSV(text) {
    const first = text.split(/\r?\n/).find(l => l.trim()) || '';
    const delim = ['\t', ';', ','].map(d => [d, first.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
    const rows = []; let row = [], cell = '', inQ = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (inQ) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else inQ = false; } else cell += ch; continue; }
      if (ch === '"') inQ = true;
      else if (ch === delim) { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += ch;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(r => r.some(c => c.trim()));
  }
  const norm = s => String(s || '').toLowerCase().replace(/[^a-zåäö0-9]/g, '');
  function findCol(head, keys) { for (const k of keys) { const i = head.findIndex(h => norm(h) === k || norm(h).startsWith(k)); if (i >= 0) return i; } return -1; }
  function groupCode(s) {
    const t = String(s || '');
    const m = t.match(/\((BII|BI|HP|BF|AP|AU|SA|ÖS)\)/i) || t.match(/^\s*(BII|BI|HP|BF)\b/i);
    if (m) return m[1].toUpperCase();
    if (/utan komplettering/i.test(t)) return 'BI'; if (/med komplettering/i.test(t)) return 'BII'; if (/högskoleprov/i.test(t)) return 'HP';
    return null;
  }

  function parseCSVPrograms(text, defTerm) {
    const rows = splitCSV(text); if (rows.length < 2) return [];
    const head = rows[0];
    const c = {
      kod: findCol(head, ['anmälningskod', 'kod', 'anmkod']), namn: findCol(head, ['utbildningsnamn', 'utbildning', 'namn', 'program']),
      lar: findCol(head, ['lärosäte', 'universitethögskola', 'högskola', 'universitet', 'skola']), ort: findCol(head, ['studieort', 'ort']),
      term: findCol(head, ['termin', 'antagningsomgång', 'omgång']), grp: findCol(head, ['urvalsgrupp']),
      pts: findCol(head, ['antagningspoäng', 'poäng', 'lägstapoäng']), BI: head.findIndex(h => norm(h) === 'bi'),
      BII: head.findIndex(h => norm(h) === 'bii'), HP: head.findIndex(h => norm(h) === 'hp'), krav: findCol(head, ['krav', 'behörighet', 'särskildbehörighet']),
      typ: findCol(head, ['typ', 'utbildningstyp']),
    };
    if (c.namn < 0 && c.kod < 0) throw new Error('Hittar ingen kolumn för utbildningens namn eller anmälningskod.');
    const out = new Map();
    for (const r of rows.slice(1)) {
      if (c.typ >= 0 && /kurs/i.test(r[c.typ] || '')) continue;
      const kod = (c.kod >= 0 ? r[c.kod] : '').trim() || (r[c.namn] + '|' + (c.lar >= 0 ? r[c.lar] : ''));
      const p = out.get(kod) || { kod, namn: c.namn >= 0 ? r[c.namn].trim() : kod, larosate: c.lar >= 0 ? (r[c.lar] || '').trim() : '', ort: c.ort >= 0 ? (r[c.ort] || '').replace(/^Studieort:\s*/i, '').trim() : '',
        termin: c.term >= 0 ? prettyTerm(r[c.term]) : defTerm, BI: '', BII: '', HP: '' };
      if (c.grp >= 0 && c.pts >= 0) { const g = groupCode(r[c.grp]); if (g && ['BI', 'BII', 'HP'].includes(g)) p[g] = (r[c.pts] || '').trim(); }
      ['BI', 'BII', 'HP'].forEach(g => { if (c[g] >= 0 && (r[c[g]] || '').trim()) p[g] = r[c[g]].trim(); });
      if (c.krav >= 0 && (r[c.krav] || '').trim()) p.kravText = r[c.krav];
      out.set(kod, p);
    }
    return [...out.values()];
  }
  function prettyTerm(t) { const m = String(t || '').match(/(HT|VT|ST)\s*(\d{2,4})/i); return m ? m[1].toUpperCase() + ' ' + (m[2].length === 2 ? '20' + m[2] : m[2]) : String(t || '').trim(); }

  /** Text kopierad från UHR:s resultatsida (Program / Namn / Lärosäte / Studieort / Kod / Termin / grupper). */
  function parseUHRText(text, defTerm) {
    const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    const out = []; let cur = null;
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if ((l === 'Program' || l === 'Kurs') && lines[i + 3] && /^Studieort:/i.test(lines[i + 3])) {
        cur = { typ: l, namn: lines[i + 1], larosate: lines[i + 2], ort: lines[i + 3].replace(/^Studieort:\s*/i, ''), kod: lines[i + 4], termin: prettyTerm(lines[i + 5]) || defTerm, BI: '', BII: '', HP: '' };
        out.push(cur); i += 5; continue;
      }
      if (!cur) continue;
      const g = groupCode(l);
      if (g && ['BI', 'BII', 'HP'].includes(g)) {
        const m = l.match(/\)\s*[\t ]+(\*|[\d.,]+)/);
        if (m) cur[g] = m[1];
      }
    }
    return out.filter(p => p.typ === 'Program');
  }

  function doImport(text) {
    const def = prettyTerm($('#importTerm').value) || $('#importTerm').value.trim() || 'okänd termin';
    let list = /Studieort:/i.test(text) && /\n\s*(Program|Kurs)\s*\n/.test('\n' + text) ? parseUHRText(text, def) : parseCSVPrograms(text, def);
    list = list.filter(p => p.BI || p.BII || p.HP);
    if (!list.length) throw new Error('Hittade inga utbildningar med antagningspoäng.');
    const seed = Object.fromEntries(D.PROGRAMS.map(p => [p.kod, p]));
    const existing = Object.fromEntries(S.programs.map(p => [p.kod, p]));
    const mapped = list.map(p => {
      let krav = [], okand = false;
      if (p.kravText) krav = parseKrav(p.kravText).ok;
      else if (existing[p.kod]) krav = existing[p.kod].krav.slice();
      else if (seed[p.kod]) krav = seed[p.kod].krav.slice();
      else { const g = SR.guessKrav(p.namn); if (g) krav = g; else okand = true; }
      const base = existing[p.kod] || seed[p.kod] || {};
      return { kod: p.kod, namn: p.namn, larosate: p.larosate, ort: p.ort, termin: p.termin || def, urval: '', BI: p.BI, BII: p.BII, HP: p.HP, krav, kravOkand: okand,
        kategori: base.kategori || SR.guessCategory(p.namn) || 'Importerade', not: base.not || '', kalla: 'Importerad (' + (p.termin || def) + ')', exempel: false };
    });
    if ($('#importMode').value === 'replace') { S.userPrograms = mapped; S.removedKods = BASE.map(p => p.kod); }
    else { const idx = Object.fromEntries(S.userPrograms.map((p, i) => [p.kod, i])); mapped.forEach(p => { if (idx[p.kod] !== undefined) S.userPrograms[idx[p.kod]] = p; else S.userPrograms.push(p); }); S.removedKods = S.removedKods.filter(k => !mapped.some(p => p.kod === k)); }
    rebuildPrograms(); save(); renderStats();
    const unk = mapped.filter(p => p.kravOkand).length;
    return mapped.length + ' utbildningar importerade.' + (unk ? ' ' + unk + ' saknar behörighetskrav – fyll i dem i tabellen nedan (annars räknas bara grundläggande behörighet).' : '');
  }
  $('#doImport').addEventListener('click', async () => {
    const msg = $('#importMsg'); msg.className = 'small';
    try {
      const f = $('#csvFile').files[0];
      let text = $('#pasteBox').value;
      if (f) { const buf = await f.arrayBuffer(); text = new TextDecoder('utf-8').decode(buf); if (text.includes('�')) text = new TextDecoder('windows-1252').decode(buf); }
      if (!text.trim()) throw new Error('Välj en fil eller klistra in text först.');
      msg.textContent = doImport(text.replace(/^﻿/, ''));
    } catch (err) { msg.className = 'small warn'; msg.textContent = err.message; }
  });

  function renderBanner() {
    const terms = [...new Set(S.programs.map(p => p.termin).filter(Boolean))];
    const ex = S.programs.some(p => p.exempel);
    $('#dataBanner').innerHTML = '<b>Antagningspoäng från ' + esc(terms.join(', ') || '–') + '</b>' + (ex ? ' (UHR:s antagningsstatistik, urval 2)' : '') +
      '. Siffrorna är <b>historiska</b> – nästa antagning kan få högre eller lägre gränser. Behörighetskraven är typiska krav; kontrollera alltid på <a href="https://www.antagning.se/" target="_blank" rel="noopener">antagning.se</a>.';
  }

  // =====================================================================
  //  MITT MÅL + MIN PLAN (träningsapp-läge)
  // =====================================================================
  const CAT_EMOJI = { 'Vård & medicin': '🩺', 'Samhälle & beteende': '🧠', 'Ekonomi': '💰', 'Teknik & data': '💻', 'Lärare': '🍎', 'Basår': '🧪', 'Importerade': '📥', 'Övrigt': '🌈' };
  const catEmoji = c => CAT_EMOJI[c] || '✨';
  /**
   * Ämnesnyckel: samma ämne på olika lärosäten och i olika varianter hamnar i samma grupp
   * ("Civilingenjör i industriell ekonomi", "Industriell ekonomi – högskoleingenjör" … → "industriell ekonomi").
   */
  const coreCache = new Map();
  const coreOf = n => { if (!coreCache.has(n)) coreCache.set(n, SR.subjectCore(n)); return coreCache.get(n); };
  const progKey = n => keyMap.get(coreOf(n).key) || coreOf(n).key;
  let keyMap = new Map();
  let groupsCache = null, groupsFor = null;
  function goalGroups() {
    if (groupsFor === S.programs) return groupsCache;
    // 1) Gruppera på ämneskärnan.
    const m = new Map();
    S.programs.forEach(p => {
      const c = coreOf(p.namn); if (!c.key) return;
      if (!m.has(c.key)) m.set(c.key, { key: c.key, cores: [], progs: [], popular: false });
      const g = m.get(c.key); g.progs.push(p); g.cores.push(c);
      if (p.exempel) g.popular = true;
    });
    // 2) Slå ihop nära varianter: "industriell ekonomi och management" → "industriell ekonomi".
    keyMap = new Map();
    const keys = [...m.keys()].sort((a, b) => a.length - b.length);
    keys.forEach(k => {
      const parent = keys.find(s => s.length >= 7 && s.length < k.length && k.startsWith(s + ' ') && (m.has(s) || keyMap.has(s)));
      if (parent) { const pg = m.get(keyMap.get(parent) || parent); const g = m.get(k); pg.progs.push(...g.progs); pg.cores.push(...g.cores); pg.popular = pg.popular || g.popular; m.delete(k); keyMap.set(k, pg.key); }
    });
    // 3) Namn, område och söktext per grupp.
    m.forEach(g => {
      const plainCore = g.cores.find(c => c.key === g.key && !c.changed);
      const common = Object.entries(g.progs.reduce((o, p) => { o[p.namn] = (o[p.namn] || 0) + 1; return o; }, {})).sort((a, b) => b[1] - a[1] || a[0].length - b[0].length)[0][0];
      // Ensamma ord som "Ekonomie"/"Politices" är halva namn – visa då det vanligaste programnamnet.
      g.namn = (plainCore && !/^\S+(ie|ices)$/i.test(plainCore.label) ? plainCore.label : common).replace(/­/g, '');
      g.loc = [...new Set(g.progs.map(p => p.larosate + ' ' + p.ort + ' ' + String(p.kod).split('-')[0]))].join(' ');
      g.names = [...new Set(g.progs.map(p => p.namn))].join(' ');
      const ex = g.progs.find(p => p.exempel);
      const cats = g.progs.reduce((o, p) => { const c = p.kategori || 'Övrigt'; o[c] = (o[c] || 0) + 1; return o; }, {});
      g.kategori = ex ? ex.kategori : Object.entries(cats).sort((a, b) => b[1] - a[1])[0][0];
      g.variants = [...new Set(g.progs.map(p => SR.degreeLabel(p.examen || '', p.namn)).filter(Boolean))];
      g.text = g.namn + ' ' + [...new Set(g.progs.map(p => p.namn))].join(' ') + ' ' + [...new Set(g.progs.map(p => p.larosate + ' ' + p.ort + ' ' + String(p.kod).split('-')[0]))].join(' ');
    });
    groupsCache = [...m.values()].sort((a, b) => a.namn.localeCompare(b.namn, 'sv')); groupsFor = S.programs;
    return groupsCache;
  }
  const goalGroup = () => goalGroups().find(g => g.key === S.goal.key) || null;
  const cutOf = p => M.parseCutoff(p.BII) || M.parseCutoff(p.BI);
  const cutVal = p => { const c = cutOf(p); return !c ? null : c.all ? 0 : c.value; };
  const hasGrades = () => S.mode === 'kurser' ? gradedRows().length > 0 : num(S.direct.jt) !== null;
  const firstName = () => (S.goal.name || '').trim().split(/\s+/)[0] || '';
  /** Målprogrammet: valt lärosäte, annars det med lägst gräns (lättast att komma in på). */
  function targetProgram() {
    const g = goalGroup(); if (!g) return null;
    if (S.goal.kod) { const p = g.progs.find(x => x.kod === S.goal.kod); if (p) return p; }
    const pool = S.goal.variant ? g.progs.filter(p => SR.degreeLabel(p.examen || '', p.namn) === S.goal.variant) : [];
    return (pool.length ? pool : g.progs).slice().sort((a, b) => (cutVal(a) ?? 99) - (cutVal(b) ?? 99))[0];
  }

  // ---------- Flik: Mitt mål ----------
  function renderGoal() {
    $('#helloName').textContent = firstName() ? ' ' + firstName() : '';
    if ($('#goalName').value !== S.goal.name) $('#goalName').value = S.goal.name;
    const qRaw = $('#goalSearch').value.trim();
    const all = goalGroups();
    const chip = g => '<button class="gchip" data-goalkey="' + esc(g.key) + '" aria-pressed="' + (g.key === S.goal.key) + '">' + esc(g.namn) +
      ' <span class="n">' + g.progs.length + (g.progs.length === 1 ? ' utbildning' : ' utbildningar') + (g.variants.length > 1 ? ' · ' + g.variants.length + ' varianter' : '') + '</span></button>';
    const byCat = list => { const cats = [...new Set(list.map(g => g.kategori))]; return cats.map(c => '<div class="cat-h">' + catEmoji(c) + ' ' + esc(c) + '</div><div class="goal-chips">' + list.filter(g => g.kategori === c).map(chip).join('') + '</div>').join(''); };
    let h = '';
    if (!qRaw) {
      h = '<p class="small muted">⭐ Populära val nedan – eller <b>sök bland alla ' + all.length.toLocaleString('sv') + ' utbildningar</b> (' + S.programs.length.toLocaleString('sv') + ' program på olika orter).</p>' + byCat(all.filter(g => g.popular));
      const sel = goalGroup(); if (sel && !sel.popular) h = '<div class="cat-h">🎯 Ditt val</div><div class="goal-chips">' + chip(sel) + '</div>' + h;
    } else {
      // Namnet väger tyngst; lärosäte/ort räknas bara vid tydlig träff (t.ex. "KTH", "Umeå").
      const byKey = new Map(SR.rank(all, qRaw, g => g.namn).map(r => [r.item.key, r]));
      // Lärosäte/ort/kod (t.ex. "KTH") räknas som träff; ord i en variants fullständiga namn ger en svagare träff.
      const bump = (getText, cap, min) => SR.rank(all, qRaw, getText).filter(r => r.score >= min).forEach(r => { const cur = byKey.get(r.item.key); const s = Math.min(r.score, cap); if (!cur || cur.score < s) byKey.set(r.item.key, Object.assign({}, r, { score: s })); });
      bump(g => g.loc, 90, 85); bump(g => g.names, 81, 100);
      const ranked = [...byKey.values()].sort((a, b) => b.score - a.score || b.item.progs.length - a.item.progs.length);
      const strong = ranked.filter(r => r.score >= 80);
      const via = [...new Set(strong.map(r => r.via).filter(Boolean))];
      if (strong.length) {
        h = '<p class="small"><b>' + strong.length + ' träffar</b> för ”' + esc(qRaw) + '”' + (via.length ? ' – vi letade också efter <b>' + via.map(esc).join('</b>, <b>') + '</b>' : '') + (strong.length > 40 ? '. De 40 bästa visas – skriv mer för att smalna av.' : '.') + '</p>' +
          '<div class="goal-chips">' + strong.slice(0, 40).map(r => r.item).map(chip).join('') + '</div>';
      } else {
        const near = ranked.filter(r => r.score >= 30).slice(0, 10).map(r => r.item);
        const cats = SR.guessCategories(qRaw);
        const sameArea = all.filter(g => cats.includes(g.kategori) && !near.includes(g)).sort((a, b) => (b.popular - a.popular) || (b.progs.length - a.progs.length)).slice(0, 10);
        h = '<div class="tip"><b>🤔 Vi hittade ingen utbildning som heter ”' + esc(qRaw) + '”.</b> Kolla stavningen – eller välj något av de närmaste alternativen nedan.</div>' +
          (near.length ? '<div class="cat-h">🔎 Närmast det du skrev</div><div class="goal-chips">' + near.map(chip).join('') + '</div>' : '') +
          (sameArea.length ? '<div class="cat-h">' + catEmoji(cats[0]) + ' Inom samma område (' + cats.map(esc).join(', ') + ')</div><div class="goal-chips">' + sameArea.map(chip).join('') + '</div>' : '') +
          '<p class="small muted" style="margin-top:12px">Finns den ändå inte? Vår lista innehåller alla program från UHR:s statistik för HT 2026. Nya program eller kurser kan du lägga till under 📊 Statistik (importera från <a href="https://www.uhr.se/studier-och-antagning/antagningsstatistik/resultatsida/?astasearchperiod=HT26&astasearchfor=' + encodeURIComponent(qRaw) + '" target="_blank" rel="noopener">UHR:s statistik</a>).</p>';
      }
    }
    $('#goalCats').innerHTML = h;

    const g = goalGroup();
    $('#goalStep2').classList.toggle('hidden', !g);
    $('#goalStep3').classList.toggle('hidden', !g);
    if (!g) return;
    $('#goalProgName').textContent = g.namn.toLowerCase();
    const showStatus = hasGrades();
    const card = (p) => {
      const sel = S.goal.kod === p.kod;
      let st = '';
      if (showStatus) { const { cls } = classifyProgram(p); st = '<span class="badge ' + STATUS[cls.status][1] + '">' + STATUS[cls.status][0] + '</span>'; }
      const dl = SR.degreeLabel(p.examen || '', p.namn);
      return '<button class="school" data-kod="' + esc(p.kod) + '" aria-pressed="' + sel + '"><div class="sn">' + esc(p.larosate) + '</div><div class="so">📍 ' + esc(p.ort || '') + (p.form ? ' · ' + esc(p.form) : '') + '</div>' +
        (p.namn.replace(/­/g, '') !== g.namn ? '<div class="pv">' + esc(p.namn.replace(/­/g, '')) + '</div>' : '') +
        '<div class="sc">' + (dl ? '<span class="tag deg">' + esc(dl) + '</span>' : '') + '<span class="tag">BI ' + cutTxt(p.BI) + '</span><span class="tag">HP ' + cutTxt(p.HP) + '</span>' + st + '</div></button>';
    };
    // Varianter (t.ex. civilingenjör / högskoleingenjör / kandidat) som filter
    const vf = g.variants.includes(S.goal.variant) ? S.goal.variant : '';
    const vcount = v => g.progs.filter(p => SR.degreeLabel(p.examen || '', p.namn) === v).length;
    const shownProgs = g.progs.filter(p => !vf || SR.degreeLabel(p.examen || '', p.namn) === vf);
    $('#goalSchools').innerHTML = (g.variants.length > 1 ? '<div class="goal-chips" style="grid-column:1/-1;margin-bottom:4px"><button class="gchip" data-variant="" aria-pressed="' + !vf + '">Alla varianter <span class="n">' + g.progs.length + '</span></button>' +
        g.variants.map(v => '<button class="gchip" data-variant="' + esc(v) + '" aria-pressed="' + (vf === v) + '">' + esc(v) + ' <span class="n">' + vcount(v) + '</span></button>').join('') + '</div>' : '') +
      shownProgs.slice().sort((a, b) => (cutVal(b) ?? 0) - (cutVal(a) ?? 0)).map(card).join('') +
      '<button class="school" data-kod="" aria-pressed="' + (!S.goal.kod) + '"><div class="sn">🤷 Spelar ingen roll</div><div class="so">Vi siktar på den med lägst gräns' + (vf ? ' bland ' + esc(vf.split(' ·')[0].toLowerCase()) + 'utbildningarna' : '') + ' och visar resten som alternativ.</div></button>';
    const tp = targetProgram();
    $('#goalNext').innerHTML = '<h2>' + (firstName() ? esc(firstName()) + ', ditt' : 'Ditt') + ' mål är satt! 🎯</h2>' +
      '<p><b>' + esc(tp.namn) + '</b> · ' + esc(tp.larosate) + (S.goal.kod ? '' : ' <span class="muted">(lägst gräns just nu)</span>') + '</p>' +
      (hasGrades()
        ? '<button class="b primary" data-goto="plan">🗺️ Visa mitt träningsprogram →</button> <button class="b" data-goto="betyg">📚 Ändra betyg</button>'
        : '<p class="small muted">Nästa steg: fyll i dina betyg så räknar vi ut hur långt du har kvar.</p><button class="b primary" data-goto="betyg">📚 Fyll i mina betyg →</button>');
  }
  $('#goalName').addEventListener('input', e => { S.goal.name = e.target.value; save(); $('#helloName').textContent = firstName() ? ' ' + firstName() : ''; });
  let gTimer; $('#goalSearch').addEventListener('input', () => { clearTimeout(gTimer); gTimer = setTimeout(renderGoal, 150); });
  $('#goalCats').addEventListener('click', e => {
    const b = e.target.closest('[data-goalkey]'); if (!b) return;
    if (S.goal.key !== b.dataset.goalkey) { S.goal.key = b.dataset.goalkey; S.goal.kod = ''; S.goal.variant = ''; S.goal.done = {}; S.goal.badges = []; lastRingPlan = null; }
    save(); renderGoal();
    $('#goalStep2').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  $('#goalSchools').addEventListener('click', e => {
    const v = e.target.closest('[data-variant]');
    if (v) { S.goal.variant = v.dataset.variant; if (S.goal.kod) S.goal.kod = ''; save(); renderGoal(); return; }
    const b = e.target.closest('[data-kod]'); if (!b) return;
    S.goal.kod = b.dataset.kod; save(); renderGoal();
    $('#goalStep3').scrollIntoView({ behavior: 'smooth', block: 'center' });
  });

  // ---------- Beräkningar för planen ----------
  const evalFor = (rows, p) => M.evaluate(rows, p.krav || [], { examType: S.examType, group: 'BII' });
  // Prövning ger i dag betyg A–F, även om du har äldre betyg (IG–MVG eller 1–5).
  const STEP_UP = { F: 'E', E: 'C', D: 'B', C: 'B', B: 'A', IG: 'E', G: 'C', VG: 'B', 1: 'C', 2: 'C', 3: 'B', 4: 'A' };
  /** Bygg träningspassen (steg) för målprogrammet. */
  function buildWorkouts(p, e, target) {
    const out = { beh: [], grade: [], merit: [], hp: null, baseMv: null, gradeMv: null, meritMv: null };
    // 1. Behörighet
    const miss = [];
    if (e.grund && !e.grund.ok && !e.grund.noExam) e.grund.missing.forEach(m => m.courses.forEach(id => miss.push(id)));
    (e.missing || []).forEach(m => (m.res.missing || []).forEach(id => miss.push(id)));
    const { uniq } = withPrereqs(miss);
    const failed = id => gradedRows().some(r => r.id === id && M.FAILED(r.grade));
    out.beh = uniq.map(id => ({ id: 'beh-' + id, em: '🧱', kind: failed(id) ? 'fail' : 'read', course: id, lang: '', title: (failed(id) ? 'Läs om eller gör prövning i ' : 'Läs ') + M.COURSE[id].name,
      text: failed(id) ? 'Du har inte fått godkänt (F eller IG) – då får du läsa om kursen på Komvux, eller göra en prövning (du pluggar själv och skriver prov på hela kursen).' : 'På Komvux – avgiftsfritt, ofta på distans. Du har rätt att läsa kurser som krävs för behörighet.', tags: [['time', '≈ ' + Math.max(1, Math.ceil(M.COURSE[id].p / 20)) + ' veckor heltid'], ['', M.COURSE[id].p + ' p']] }));
    out.noExam = !!(e.grund && e.grund.noExam);
    if (e.direct) return out;
    // Utgångsläge: som om behörighetskurserna var klara med C
    const base = gradedRows().concat(uniq.map(id => newRow(id, { grade: 'C', kompl: true, utokad: true })));
    out.baseMv = evalFor(base, p).meritvarde;
    if (target === null) return out;
    // 2. Höj betyg (girigt: störst effekt först) tills gränsen nås
    let rows = base.slice(); let mv = out.baseMv;
    // Hoppa över samlingsposter som "Individuellt val 200 p" – de går inte att läsa om som en kurs.
    const cands = gradedRows().filter(r => !r.utokad && !r.kompl && STEP_UP[r.grade] && M.COURSE[r.id] && !M.COURSE[r.id].ga && !(r.id === 'Ovr' && (Number(r.p) > 150 || /programfördjupning|individuellt val|inriktning|yrkeskurser/i.test(r.name || ''))))
      .sort((a, b) => (M.GRADE_VALUE[STEP_UP[b.grade]] - M.GRADE_VALUE[b.grade]) * b.p - (M.GRADE_VALUE[STEP_UP[a.grade]] - M.GRADE_VALUE[a.grade]) * a.p);
    for (const r of cands) {
      if (mv >= target || out.grade.length >= 8) break;
      const to = STEP_UP[r.grade];
      rows = rows.map(x => x === r ? Object.assign({}, r, { grade: to, kompl: true, origGrade: r.grade }) : x);
      const nmv = evalFor(rows, p).meritvarde;
      if (nmv <= mv) continue;
      out.grade.push({ id: 'raise-' + r.id + (r.lang || ''), em: '📈', kind: 'raise', course: r.id, lang: r.lang || '', title: 'Höj ' + (r.name || M.COURSE[r.id].name) + (r.lang ? ' (' + r.lang + ')' : '') + ' från ' + r.grade + ' till ' + to,
        text: 'Gör en <b>prövning</b>: du pluggar själv och skriver prov på hela kursen (högst 500 kr, i valfri kommun). Komvux låter dig normalt inte läsa om en kurs du redan har godkänt i.', tags: [['gain', '+' + fmt(nmv - mv) + ' mv'], ['time', '≈ ' + Math.max(1, Math.ceil(r.p / 20)) + ' veckor']] });
      mv = nmv;
    }
    out.gradeMv = mv;
    // 3. Meritkurser (lägg till på Komvux)
    const has = id => gradedRows().some(r => r.id === id && M.PASSED(r.grade));
    const add = [];
    if (!has('En7')) add.push(['En7', '']);
    const mathTop = Math.max(0, ...gradedRows().filter(r => M.PASSED(r.grade) && M.COURSE[r.id] && M.COURSE[r.id].math).map(r => M.COURSE[r.id].math));
    const nextMath = { 1: 'Ma2c', 2: 'Ma3c', 3: 'Ma4', 4: 'Ma5' }[mathTop];
    if (nextMath && M.COURSE[nextMath]) add.push([nextMath, '']);
    const langTop = {};
    gradedRows().filter(r => M.COURSE[r.id] && M.COURSE[r.id].ml && M.PASSED(r.grade)).forEach(r => { const s = Number(r.id.slice(2)); langTop[r.lang || ''] = Math.max(langTop[r.lang || ''] || 0, s); });
    Object.entries(langTop).forEach(([l, s]) => { if (s >= 2 && s < 5) add.push(['ML' + (s + 1), l]); });
    // Störst effekt först, och räkna ökningen i tur och ordning (taket 2,5 gör att kurserna inte alltid adderas).
    const solo = ([id, lang]) => evalFor(base.concat([newRow(id, { grade: 'C', kompl: true, utokad: true, lang })]), p).meritvarde;
    add.sort((a, b) => solo(b) - solo(a));
    let mrows = base.slice(); let mmv = out.baseMv;
    add.forEach(([id, lang]) => {
      const next = mrows.concat([newRow(id, { grade: 'C', kompl: true, utokad: true, lang })]);
      const nmv = evalFor(next, p).meritvarde;
      const gain = M.round2(nmv - mmv);
      if (gain <= 0) return;
      mrows = next; mmv = nmv;
      out.merit.push({ id: 'merit-' + id + lang, em: '⭐', kind: 'merit', course: id, lang, title: 'Läs ' + M.COURSE[id].name + (lang ? ' – ' + lang : ''), text: 'Meritkurs – det räcker med E. Den krävs inte för behörighet, så du har ingen lagstadgad rätt till platsen, men många kommuner antar ändå. Alternativ: prövning.', tags: [['gain', '+' + fmt(gain) + ' mv'], ['time', '≈ ' + Math.max(1, Math.ceil(M.COURSE[id].p / 20)) + ' veckor']] });
    });
    out.meritMv = mmv;
    return out;
  }

  function ringsSVG(vals) {
    const R = [70, 54, 38], C = ['var(--ring-a)', 'var(--ring-b)', 'var(--ring-c)'];
    return '<svg width="170" height="170" viewBox="0 0 170 170">' + R.map((r, i) => {
      const len = 2 * Math.PI * r, off = len * (1 - Math.max(0, Math.min(1, vals[i] / 100)));
      return '<circle class="ring-bg" cx="85" cy="85" r="' + r + '" stroke-width="13"></circle>' +
        '<circle class="ring" cx="85" cy="85" r="' + r + '" stroke-width="13" stroke="' + C[i] + '" stroke-dasharray="' + len.toFixed(1) + '" stroke-dashoffset="' + len.toFixed(1) + '" data-off="' + off.toFixed(1) + '"></circle>';
    }).join('') + '</svg>';
  }
  const workoutHTML = w => '<div class="workout' + (S.goal.done[w.id] ? ' done' : '') + (w.id === nextWid ? ' next' : '') + '"><div class="em">' + w.em + '</div><div>' + (w.id === nextWid ? '<span class="next-lbl">Nästa uppdrag</span>' : '') + '<div class="wt">' + esc(w.title) + '</div><div class="wd">' + w.text + '</div>' +
    (w.tags && w.tags.length ? '<div class="tags">' + w.tags.map(t => '<span class="tag ' + t[0] + '">' + esc(t[1]) + '</span>').join('') + '</div>' : '') + workoutExtras(w) + '</div>' +
    '<input type="checkbox" class="check" data-wid="' + esc(w.id) + '" aria-label="Klart: ' + esc(w.title) + '"' + (S.goal.done[w.id] ? ' checked' : '') + '></div>';
  const secH = (ico, bg, title, note) => '<div class="sec-h"><div class="ico" style="background:' + bg + '">' + ico + '</div><div><h2>' + title + '</h2>' + (note ? '<div class="note">' + note + '</div>' : '') + '</div></div>';

  // ---------- Komvux: länkar, kommun och kurser nära dig ----------
  // Kurser hämtas från Skolverkets öppna API för planerade utbildningar (typeOfSchool=vuxgy = gymnasial komvux).
  // Kommunen tas fram från position via OpenStreetMap (Nominatim) – positionen avrundas och bara kommunnamnet sparas.
  const PE = 'https://api.skolverket.se/planned-educations/v4';
  const PEH = { headers: { Accept: 'application/vnd.skolverket.plannededucations.api.v4.hal+json' } };
  const LAN = { '01': 'Stockholms län', '03': 'Uppsala län', '04': 'Södermanlands län', '05': 'Östergötlands län', '06': 'Jönköpings län', '07': 'Kronobergs län', '08': 'Kalmar län', '09': 'Gotlands län', '10': 'Blekinge län', '12': 'Skåne län', '13': 'Hallands län', '14': 'Västra Götalands län', '17': 'Värmlands län', '18': 'Örebro län', '19': 'Västmanlands län', '20': 'Dalarnas län', '21': 'Gävleborgs län', '22': 'Västernorrlands län', '23': 'Jämtlands län', '24': 'Västerbottens län', '25': 'Norrbottens län' };
  const peCache = new Map();
  function peGet(path) {
    if (peCache.has(path)) return peCache.get(path);
    const pr = fetch(PE + path, PEH).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then(j => j.body || j);
    peCache.set(path, pr); pr.catch(() => peCache.delete(path));
    return pr;
  }
  let kommunList = null;
  async function kommuner() {
    if (!kommunList) {
      const b = await peGet('/support/geographical-areas');
      kommunList = (Array.isArray(b) ? b : []).filter(a => a.areaType === 'MUNICIPALITY' && /^\d{4}$/.test(a.code)).map(a => ({ code: a.code, name: a.name })).sort((a, b) => a.name.localeCompare(b.name, 'sv'));
    }
    return kommunList;
  }
  const place = () => (S.place && S.place.code ? S.place : null);
  const gq = q => 'https://www.google.com/search?q=' + encodeURIComponent(q);
  const courseName = (id, lang) => {
    const c = M.COURSE[id]; if (!c) return id;
    return c.ml ? (lang ? lang + ' ' + (c.ml + 0) : c.name) : c.name;
  };
  // Länkar per uppdrag
  function linksFor(w) {
    const k = place() ? place().name : '', inK = k ? ' i ' + k : '';
    const nm = w.course ? courseName(w.course, w.lang) : '';
    const subj = nm.replace(/\s+\S+$/, '');
    const L = [];
    const plan = ['Ämnesplan – vad kursen innehåller', gq('site:skolverket.se ämnesplan ' + subj)];
    const komvux = ['Komvux' + (k ? inK : ' i din kommun'), gq('komvux ' + (k || '') + ' ansökan gymnasial')];
    const prov = ['Prövning' + inK, gq('prövning komvux ' + (k || '') + ' ' + nm)];
    if (w.kind === 'read') L.push(komvux, ['Utbildningsguiden (Skolverket)', 'https://utbildningsguiden.skolverket.se/'], plan);
    if (w.kind === 'fail') L.push(komvux, prov, plan);
    if (w.kind === 'merit') L.push(komvux, prov, plan);
    if (w.kind === 'raise') {
      L.push(prov, plan);
      if (/^Ma/.test(w.course)) L.push(['Matteboken.se (gratis)', 'https://www.matteboken.se/']);
    }
    if (w.kind === 'hp') L.push(['Anmälan & datum (studera.nu)', 'https://www.studera.nu/hogskoleprov/'], ['Gamla prov att öva på', gq('studera.nu högskoleprovet gamla prov facit')]);
    if (w.kind === 'syv') L.push(['Fråga en SYV gratis (FrågaSYV)', 'https://www.fragasyv.se/'], ['SYV' + (k ? inK : ' på komvux'), gq('studie- och yrkesvägledare komvux ' + k)]);
    if (w.kind === 'apply') L.push(['antagning.se', 'https://www.antagning.se/'], ['Viktiga datum', 'https://www.antagning.se/se/info/sista-ansokningsdag']);
    return L;
  }
  function workoutExtras(w) {
    if (!w.kind) return '';
    const L = linksFor(w);
    let h = L.length ? '<div class="wlinks">' + L.map(l => '<a class="wlink" href="' + esc(l[1]) + '" target="_blank" rel="noopener">' + esc(l[0]) + ' ↗</a>').join('') + '</div>' : '';
    if (['read', 'fail', 'merit'].includes(w.kind)) h += '<button class="b where-btn" type="button" data-where="' + esc(w.id) + '" data-course="' + esc(w.course) + '" data-lang="' + esc(w.lang || '') + '">📍 Var kan jag läsa ' + esc(courseName(w.course, w.lang)) + '?</button><div class="where hidden" data-for="' + esc(w.id) + '"></div>';
    return h;
  }
  // Kommun-kort och regelruta (visas i planen om det finns kurser att läsa)
  function placeCardHTML() {
    const p = place();
    if (p) return '<div class="card place-card"><span class="pin">📍</span><div>Kurser och länkar visas för <b>' + esc(p.name) + '</b>' + (p.auto ? ' <span class="muted small">(från din position)</span>' : '') + '</div><button class="b" type="button" data-act="place-change">Byt kommun</button></div>';
    return '<div class="card place-card ask"><span class="pin">📍</span><div><b>Hitta Komvux-kurser nära dig</b><div class="small muted">Välj kommun så letar vi upp kurserna i Skolverkets databas och visar var du kan söka.</div>' +
      '<div class="row" style="margin-top:10px"><button class="b primary" type="button" data-act="geo">📍 Använd min position</button><select id="placeSel" aria-label="Välj kommun"><option value="">… eller välj kommun</option></select></div>' +
      '<div class="small muted" style="margin-top:6px">Positionen avrundas till ungefär 1 km och skickas till OpenStreetMap för att ta reda på kommunen. Bara kommunnamnet sparas.</div><div class="place-msg small"></div></div></div>';
  }
  const rulesHTML = () => '<details class="card rules"><summary>ℹ️ <b>Så funkar Komvux</b> – vem får läsa vad?</summary><ul>' +
    '<li><b>Vem:</b> du kan börja på gymnasial Komvux från och med andra halvåret det år du fyller 20 – tidigare om du redan har gått klart gymnasiet. Komvux är avgiftsfritt.</li>' +
    '<li><b>Rätt att läsa:</b> du har rätt att läsa det som krävs för <b>grundläggande</b> och <b>särskild behörighet</b> till högskolan (skollagen 20 kap.).</li>' +
    '<li><b>Redan godkänd (A–E)?</b> Då får du normalt <b>inte</b> läsa om kursen för att höja betyget. Gör en <b>prövning</b> i stället – högst 500 kr och i vilken kommun som helst.</li>' +
    '<li><b>Fått F?</b> Då får du läsa om kursen, eller göra en prövning.</li>' +
    '<li><b>Meritkurser</b> som inte krävs för behörighet ger ingen lagstadgad rätt till plats – men kommunen kan anta dig. Sök ändå!</li>' +
    '<li><b>Nya namn:</b> sedan 1 juli 2025 heter kurserna <i>nivåer</i> på Komvux, t.ex. <i>Matematik nivå 2c</i> = Matematik 2c, <i>Matematik – fortsättning nivå 2</i> = Matematik 4 och <i>Fysik nivå 1b</i> = Fysik 1a.</li>' +
    '</ul><p class="small muted">Reglerna kan tolkas lite olika mellan kommuner – fråga Komvux eller en studie- och yrkesvägledare i din kommun. Källor: <a href="https://www.skolverket.se/styrning-och-ansvar/anordna-utbildning/anordna-utbildning-inom-komvux/organisera-och-genomfora-bedomning-av-behorighet-inom-komvux/bedomning-av-behorighet-inom-komvux-pa-gymnasial-niva" target="_blank" rel="noopener">Skolverket</a>, <a href="https://vuxenutbildning.stockholm/gymnasial-komvux/jag-vill-hoja-mina-betyg-gar-det/" target="_blank" rel="noopener">Stockholms stad</a>.</p></details>';
  async function fillPlaceSel() {
    const sel = document.getElementById('placeSel'); if (!sel || sel.options.length > 1) return;
    try { (await kommuner()).forEach(k => sel.add(new Option(k.name, k.code))); }
    catch (e) { sel.options[0].textContent = 'Kunde inte hämta kommunlistan'; }
  }
  async function setPlaceByName(raw, auto) {
    const list = await kommuner();
    const norm = s => String(s || '').toLowerCase().replace(/\s+(kommun|stad|municipality)$/, '').trim();
    const n = norm(raw);
    const hit = list.find(k => k.name.toLowerCase() === n) || list.find(k => k.name.toLowerCase() + 's' === n) || list.find(k => n.startsWith(k.name.toLowerCase()));
    if (!hit) return false;
    S.place = { code: hit.code, name: hit.name, auto: !!auto }; save(); return true;
  }
  function geoLocate(btn) {
    const msg = btn.closest('.place-card').querySelector('.place-msg');
    if (!navigator.geolocation) { msg.textContent = 'Din webbläsare kan inte dela position – välj kommun i listan.'; return; }
    btn.disabled = true; msg.textContent = 'Letar efter din position …';
    navigator.geolocation.getCurrentPosition(async pos => {
      try {
        const lat = pos.coords.latitude.toFixed(2), lon = pos.coords.longitude.toFixed(2);
        const r = await fetch('https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=10&accept-language=sv&lat=' + lat + '&lon=' + lon);
        const j = await r.json(); const a = j.address || {};
        const ok = await setPlaceByName(a.municipality || a.city || a.town || a.village || '', true);
        if (!ok) { msg.textContent = 'Hittade ingen svensk kommun för din position – välj i listan.'; btn.disabled = false; return; }
        rerenderPlanKeepScroll();
        toast('<span class="ti">📍</span><div><b>' + esc(S.place.name) + '</b><span>Nu visar vi kurser nära dig</span></div>', 'good');
      } catch (e) { msg.textContent = 'Kunde inte slå upp kommunen just nu – välj i listan.'; btn.disabled = false; }
    }, () => { msg.textContent = 'Du delade inte positionen – välj kommun i listan i stället.'; btn.disabled = false; }, { enableHighAccuracy: false, timeout: 12000, maximumAge: 600000 });
  }
  function rerenderPlanKeepScroll() { const y = window.scrollY; renderPlan(); window.scrollTo({ top: y }); }
  // Sedan 1 juli 2025 (Gy25) heter kurserna "nivåer" på Komvux. Källa: Stockholms stad, "Motsvarande nivåer i nya läroplanen GY25".
  // Första namnet är det nya (används som sökord), övriga är gamla namn som också godtas.
  const NIVA = {
    Ma1a: ['matematik nivå 1a'], Ma1b: ['matematik nivå 1b'], Ma1c: ['matematik nivå 1c'],
    Ma2a: ['matematik nivå 2a'], Ma2b: ['matematik nivå 2b'], Ma2c: ['matematik nivå 2c'],
    Ma3b: ['matematik fortsättning nivå 1b'], Ma3c: ['matematik fortsättning nivå 1c'],
    Ma4: ['matematik fortsättning nivå 2'], Ma5: ['matematik fördjupning nivå 1'],
    En5: ['engelska nivå 1'], En6: ['engelska nivå 2'], En7: ['engelska nivå 3'],
    Sv1: ['svenska nivå 1'], Sv2: ['svenska nivå 2'], Sv3: ['svenska nivå 3'],
    Sva1: ['svenska som andraspråk nivå 1'], Sva2: ['svenska som andraspråk nivå 2'], Sva3: ['svenska som andraspråk nivå 3'],
    Fy1a: ['fysik nivå 1b'], Fy1b1: ['fysik nivå 1a1'], Fy1b2: ['fysik nivå 1a2'], Fy2: ['fysik nivå 2'],
    Ke1: ['kemi nivå 1'], Ke2: ['kemi nivå 2'], Bi1: ['biologi nivå 1'], Bi2: ['biologi nivå 2']
  };
  const normT = s => ' ' + String(s || '').toLowerCase().replace(/[^a-z0-9åäö]+/g, ' ').trim() + ' ';
  function aliasesFor(id, lang) {
    const c = M.COURSE[id] || {}; const old = normT(courseName(id, lang)).trim();
    if (c.ml) {
      const l = normT(lang).trim(), n = c.ml - 2; // ML3 = fortsättning nivå 1
      return l ? [l + ' fortsättning nivå ' + n, 'moderna språk fortsättning nivå ' + n + ' ' + l, old] : [old];
    }
    const a = (NIVA[id] || []).slice();
    const m = old.match(/^(.*) (\d\w*)$/); // generellt: "historia 1b" → "historia nivå 1b"
    if (!a.length && m) a.push(m[1] + ' nivå ' + m[2]);
    a.push(old);
    return a;
  }
  // Matchar en Komvux-titel, t.ex. "Matematik - fortsättning, Nivå 1c" ↔ Ma3c, "Engelska Nivå 3 (Engelska 7)" ↔ En7
  function titleMatches(title, al) {
    const t = normT(title);
    if (/andraspråk/.test(t) && !al.some(a => /andraspråk/.test(a))) return false;
    return al.some(a => t.includes(' ' + a + ' '));
  }
  const dateSv = d => { try { return new Date(d).toLocaleDateString('sv-SE', { day: 'numeric', month: 'short', year: 'numeric' }); } catch (e) { return d; } };
  async function findCourses(course, lang) {
    const p = place(); if (!p) return { tier: null, list: [] };
    const al = aliasesFor(course, lang);
    // Sökningen är relevanssorterad och ger max 200 träffar – sök på det nya namnet och filtrera sedan exakt.
    const q = '&searchTerm=' + encodeURIComponent(al[0]) + '&size=200';
    const today = new Date().toISOString().slice(0, 10);
    const clean = b => {
      const seen = new Set();
      return ((b._embedded || {}).listedAdultEducationEvents || []).filter(x => titleMatches(x.titleSv, al))
        .filter(x => { const k = x.providerName + '|' + x.semesterStartFrom + '|' + x.distance + '|' + x.paceOfStudy; if (seen.has(k)) return false; seen.add(k); return true; })
        .sort((a, b) => (a.semesterStartFrom < today) - (b.semesterStartFrom < today) || String(a.semesterStartFrom).localeCompare(String(b.semesterStartFrom)));
    };
    let list = clean(await peGet('/adult-education-events?typeOfSchool=vuxgy&geographicalAreaCode=' + p.code + q));
    if (list.length) return { tier: 'kommun', list };
    const lan = LAN[p.code.slice(0, 2)];
    if (lan) { list = clean(await peGet('/adult-education-events?typeOfSchool=vuxgy&county=' + encodeURIComponent(lan) + q)); if (list.length) return { tier: 'lan', lan, list }; }
    return { tier: 'none', list: [] };
  }
  async function eventLink(id) {
    try { const d = await peGet('/adult-education-events/' + encodeURIComponent(id)); return (d.contactInfo && d.contactInfo.web) || null; } catch (e) { return null; }
  }
  async function loadWhere(box, course, lang) {
    const p = place();
    if (!p) { box.innerHTML = '<p class="small">Välj din kommun ovanför stegen (📍) så letar vi upp kurserna.</p>'; return; }
    const nm = courseName(course, lang);
    box.innerHTML = '<p class="small muted">Söker efter ' + esc(nm) + ' i Skolverkets databas …</p>';
    try {
      const r = await findCourses(course, lang);
      const fall = '<p class="small">Hittar du inte kursen? Alla kommuner finns inte i Skolverkets databas än. <a href="' + esc(gq('komvux ' + p.name + ' ' + nm)) + '" target="_blank" rel="noopener">Sök på Komvux ' + esc(p.name) + ' ↗</a> · <a href="https://utbildningsguiden.skolverket.se/" target="_blank" rel="noopener">Utbildningsguiden ↗</a></p>';
      if (!r.list.length) { box.innerHTML = '<p class="small"><b>Inga kurstillfällen för ' + esc(nm) + ' i ' + esc(p.name) + ' eller ' + esc(LAN[p.code.slice(0, 2)] || 'länet') + '</b> i Skolverkets databas just nu.</p>' + fall; return; }
      const top = r.list.slice(0, 4);
      const links = await Promise.all(top.map(x => eventLink(x.educationEventId)));
      const head = r.tier === 'kommun' ? 'I ' + esc(p.name) : 'Närmast: i ' + esc(r.lan) + ' <span class="muted">(inget i ' + esc(p.name) + ')</span>';
      box.innerHTML = '<div class="wh-h">' + head + ' · ' + r.list.length + ' tillfälle' + (r.list.length === 1 ? '' : 'n') + '</div>' +
        top.map((x, i) => '<a class="wh-item" href="' + esc(links[i] || gq('komvux ' + x.municipality + ' ' + nm)) + '" target="_blank" rel="noopener"><div><b>' + esc(x.titleSv) + '</b>' +
          '<span>' + esc(x.providerName || '') + (x.municipality && r.tier !== 'kommun' ? ' · ' + esc(x.municipality) : '') + ' · start ' + esc(dateSv(x.semesterStartFrom)) + (x.paceOfStudy ? ' · ' + Math.round(Number(x.paceOfStudy)) + ' %' : '') + '</span>' +
          '<span class="wh-tags">' + (x.distance ? '<i class="tag time">Distans</i>' : '<i class="tag">På plats</i>') + (x.lastApplicationDate ? '<i class="tag hot">Sök senast ' + esc(dateSv(x.lastApplicationDate)) + '</i>' : '') + '</span></div><span class="go">' + (links[i] ? 'Ansök' : 'Sök') + ' ↗</span></a>').join('') +
        (r.tier === 'lan' ? '<p class="small muted">Kurser i en annan kommun kräver oftast att din hemkommun godkänner det – fråga Komvux ' + esc(p.name) + '.</p>' : '') + fall;
    } catch (e) {
      box.innerHTML = '<p class="small">Kunde inte nå Skolverkets databas just nu. <a href="' + esc(gq('komvux ' + p.name + ' ' + nm)) + '" target="_blank" rel="noopener">Sök på Komvux ' + esc(p.name) + ' ↗</a></p>';
    }
  }
  $('#planView').addEventListener('click', e => {
    const wb = e.target.closest('[data-where]');
    if (wb) {
      const box = $('#planView').querySelector('.where[data-for="' + (window.CSS && CSS.escape ? CSS.escape(wb.dataset.where) : wb.dataset.where) + '"]');
      if (!box) return;
      const open = box.classList.toggle('hidden') === false;
      wb.setAttribute('aria-expanded', String(open));
      if (open) loadWhere(box, wb.dataset.course, wb.dataset.lang);
      return;
    }
    const a = e.target.closest('[data-act]');
    if (a && a.dataset.act === 'geo') geoLocate(a);
    if (a && a.dataset.act === 'place-change') { S.place = null; save(); rerenderPlanKeepScroll(); }
  });
  $('#planView').addEventListener('change', async e => {
    if (e.target.id !== 'placeSel' || !e.target.value) return;
    const k = (await kommuner()).find(x => x.code === e.target.value); if (!k) return;
    S.place = { code: k.code, name: k.name, auto: false }; save(); rerenderPlanKeepScroll();
  });

  // ---------- Flik: Min plan ----------
  function renderPlan() {
    const v = $('#planView');
    const g = goalGroup();
    if (!g) { v.innerHTML = '<div class="card empty pop"><div class="bigemoji">🎯</div><h2>Sätt ett mål först</h2><p class="muted">Välj vilken utbildning du drömmer om, så bygger vi ditt träningsprogram.</p><button class="b primary" data-goto="mal">Välj mitt mål →</button></div>'; return; }
    const p = targetProgram();
    if (!hasGrades()) { v.innerHTML = '<div class="card empty pop"><div class="bigemoji">📚</div><h2>Fyll i dina betyg</h2><p class="muted">Ditt mål: <b>' + esc(p.namn) + '</b> på ' + esc(p.larosate) + '. Nu behöver vi veta var du står idag.</p><button class="b primary" data-goto="betyg">Fyll i mina betyg →</button></div>'; return; }

    const { e, cls } = classifyProgram(p);
    const eligible = !!e.eligibleBII;
    // Idag (utan kompletteringar) konkurrerar du i BI. Läser du in eller höjer kurser konkurrerar du i BII.
    const cBI = M.parseCutoff(p.BI), cBII = M.parseCutoff(p.BII) || cBI;
    const inBII = hasKompl() || !eligible;
    const c = inBII ? cBII : (cBI || cBII); const target = c ? (c.all ? 0 : c.value) : null;
    const routeTarget = cBII ? (cBII.all ? 0 : cBII.value) : target;
    const groupTxt = c === cBI && !inBII ? 'BI' : (M.parseCutoff(p.BII) ? 'BII' : 'BI');
    const mvNow = e.direct ? (e.mvBII ?? e.mvBI) : (eligible ? (hasKompl() ? e.mvBII : e.mvBI) : e.evBII && e.evBII.meritvarde);
    const W = buildWorkouts(p, e, routeTarget);
    const mvRef = eligible ? mvNow : (W.baseMv ?? mvNow);
    const gap = target !== null && mvRef !== null ? M.round2(target - mvRef) : null;
    const hpCut = M.parseCutoff(p.HP); const hp = myHP();
    const hpOk = hpCut && hp !== null && (hpCut.all || hp >= hpCut.value);
    const name = firstName();

    // Ringar
    const kravTot = (p.krav || []).length + 1;
    const kravOk = kravTot - (e.missing || []).length - (e.grund && !e.grund.ok ? 1 : 0);
    const ringBeh = eligible ? 100 : Math.round(100 * kravOk / kravTot);
    const ringMv = target === null ? 0 : target === 0 ? (eligible ? 100 : 0) : Math.round(100 * Math.min(1, (mvRef || 0) / target));
    // Pass
    const extra = [];
    if (hpCut && !hpCut.all) extra.push({ id: 'hp', kind: 'hp', em: '✍️', title: 'Skriv högskoleprovet – sikta på ' + fmt(hpCut.value), text: (hp !== null ? (hpOk ? 'Du har ' + fmt(hp) + ' – det räckte förra året! 🎉' : 'Du har ' + fmt(hp) + ' – ' + fmt(hpCut.value - hp) + ' kvar.') : 'En egen chans parallellt med betygen. Provet går på våren och hösten – anmälan på studera.nu.') + (eligible ? '' : ' Obs! Provet ger inte behörighet.'), tags: [['', 'Urvalsgrupp HP']] });
    extra.push({ id: 'syv', kind: 'syv', em: '💬', title: 'Prata med en studie- och yrkesvägledare', text: 'På din skola eller på Komvux – de hjälper dig att lägga upp kurserna.', tags: [['time', '30 min']] });
    extra.push({ id: 'apply', kind: 'apply', em: '📨', title: 'Sök på antagning.se', text: 'Sista dag brukar vara <b>15 april</b> (hösttermin) och <b>15 oktober</b> (vårtermin). Lägg ' + esc(p.namn) + ' högst och reservalternativ under.', tags: [['hot', 'Missa inte!']] });
    const route = W.grade.length ? 'grade' : 'merit';
    const counted = [...W.beh, ...(gap > 0 ? (route === 'grade' ? W.grade : W.merit) : []), ...extra];
    // Två steg är redan gjorda (mål + betyg) – de räknas in, så att planen aldrig börjar på noll.
    const setupN = 2;
    const doneN = counted.filter(w => S.goal.done[w.id]).length;
    const totalN = counted.length + setupN, doneAll = doneN + setupN, leftN = totalN - doneAll;
    const ringPlan = Math.round(100 * doneAll / totalN);
    const nextW = counted.find(w => !S.goal.done[w.id]);
    nextWid = nextW ? nextW.id : null;
    const segs = '<span class="seg done" title="Mål valt">🎯</span><span class="seg done" title="Betyg ifyllda">📚</span>' +
      counted.map(w => '<span class="seg' + (S.goal.done[w.id] ? ' done' : w.id === nextWid ? ' next' : '') + '" title="' + esc(w.title) + '"></span>').join('') +
      '<span class="seg goal' + (leftN === 0 ? ' done' : '') + '" title="Mål">🏁</span>';
    const progMsg = leftN === 0 ? '<b>Alla steg klara!</b> Nu återstår bara att söka och hålla tummarna 🏆'
      : doneAll / totalN < .5 ? 'Du har redan klarat <b>' + doneAll + ' av ' + totalN + '</b> steg – bra start!'
      : 'Bara <b>' + leftN + '</b> steg kvar till mål! 🔥';

    // Coach-meddelande
    let emoji, head, msg;
    if (!eligible && W.noExam) { emoji = '🧱'; head = 'Först: en gymnasieexamen'; msg = 'Du behöver en examen innan vi kan träna på meritvärdet. Komvux eller folkhögskola är din väg – boka tid med en SYV.'; }
    else if (!eligible) { emoji = '🧱'; head = 'Först behörigheten – sen meritvärdet'; msg = 'Du saknar ' + W.beh.length + (W.beh.length === 1 ? ' kurs. Klara den' : ' kurser. Klara dem') + ' så är du med i matchen!'; }
    else if (cls.status === 'in') { emoji = '🏆'; head = 'Du är i mål!'; msg = 'Med förra årets gräns hade du kommit in' + (gap !== null && gap < 0 ? ' med ' + fmt(-gap) + ' poängs marginal' : '') + '. Håll formen – gränserna ändras varje år.'; }
    else if (cls.status === 'near') { emoji = '💪'; head = 'Nästan där!'; msg = 'Bara ' + fmt(gap) + ' poäng kvar till förra årets gräns. Ett par pass till så är du där.'; }
    else if (gap !== null && gap > 0) { emoji = '🏋️'; head = 'Dags att träna!'; msg = fmt(gap) + ' poäng kvar. Det är en utmaning – men här är ditt program, steg för steg.'; }
    else { emoji = '🧭'; head = 'Ditt program'; msg = 'Det finns ingen jämförbar gräns för det här programmet – fokusera på behörigheten och sök!'; }
    if (hpOk && cls.status !== 'in') msg += ' Och ditt högskoleprov räckte redan förra året! ✍️';

    let h = '<div class="card coach pop"><div class="rings">' + ringsSVG([ringBeh, ringMv, ringPlan]) + '<div class="center"><div>' + emoji + '<small>' + ringPlan + '% klart</small></div></div></div>' +
      '<div><div class="goal-line">' + (name ? esc(name) + (/[sxz]$/i.test(name) ? '' : 's') + ' mål' : 'Ditt mål') + ' 🎯 ' + esc(p.namn) + ' · ' + esc(p.larosate) + '</div><h2>' + head + '</h2><div class="msg">' + msg + '</div>' +
      '<div class="legend"><span><i style="background:var(--ring-a)"></i>Behörighet ' + ringBeh + '%</span><span><i style="background:var(--ring-b)"></i>Meritvärde ' + ringMv + '%</span><span><i style="background:var(--ring-c)"></i>Planen ' + ringPlan + '%</span></div>' +
      '<div style="margin-top:12px"><button class="b" data-goto="mal">🔄 Byt mål</button></div></div></div>';

    // Resan: ett segment per steg, nästa steg pulserar (målgradient + Zeigarnik)
    h += '<div class="card journey-card"><div class="journey" role="img" aria-label="' + doneAll + ' av ' + totalN + ' steg klara">' + segs + '</div><div class="journey-txt">' + progMsg + '</div></div>';

    // Statistik + mätare
    h += '<div class="stats"><div class="stat c1"><div class="v"' + (mvRef !== null ? ' data-n="' + mvRef + '"' : '') + '>' + fmt(mvRef) + '</div><div class="l">' + (eligible ? 'Ditt meritvärde här' : 'Ditt meritvärde (när du är behörig)') + '</div></div>' +
      '<div class="stat c2"><div class="v"' + (target ? ' data-n="' + target + '"' : '') + '>' + (target === null ? '–' : target === 0 ? 'Alla in' : fmt(target)) + '</div><div class="l">Gräns ' + esc(p.termin || '') + ' (' + groupTxt + ')' + (groupTxt === 'BI' && M.parseCutoff(p.BII) && !M.parseCutoff(p.BII).all ? ' · BII ' + fmt(M.parseCutoff(p.BII).value) : '') + '</div></div>' +
      '<div class="stat c3"><div class="v"' + (gap > 0 ? ' data-n="' + gap + '"' : '') + '>' + (gap === null ? '–' : gap <= 0 ? '0 🎉' : fmt(gap)) + '</div><div class="l">Poäng kvar</div></div>' +
      '<div class="stat c4"><div class="v">' + (hp === null ? '–' : fmt(hp)) + '</div><div class="l">Ditt HP' + (hpCut && !hpCut.all ? ' (gräns ' + fmt(hpCut.value) + ')' : '') + '</div></div></div>';
    if (target && mvRef !== null) {
      const lo = 10, hi = 22.5, pos = x => Math.max(0, Math.min(100, (x - lo) / (hi - lo) * 100));
      const st = planAnim && !reduceMotion() ? 0 : null;
      h += '<div class="card"><b>Din väg mot gränsen</b><div class="meter"><div class="fill" data-w="' + pos(mvRef) + '" style="width:' + (st ?? pos(mvRef)) + '%"></div><div class="mark" style="left:' + pos(target) + '%"><span>🏁 ' + fmt(target) + '</span></div><div class="me" data-l="' + pos(mvRef) + '" style="left:' + (st ?? pos(mvRef)) + '%">🏃</div>' +
        '<div class="scale" style="left:0">10,00</div><div class="scale" style="right:0">22,50</div></div></div>';
    }

    // Kommun för kurssök + regler (bara om planen innehåller kurser att läsa eller höja)
    if (W.beh.length || W.grade.length || W.merit.length || W.noExam) h += placeCardHTML() + rulesHTML();

    // Träningsprogram
    if (W.noExam) h += secH('🧱', 'linear-gradient(135deg,var(--pink),var(--orange))', 'Steg 1 · Gymnasieexamen', 'Grunden för allt') +
      '<div class="workout"><div class="em">🎓</div><div><div class="wt">Skaffa grundläggande behörighet</div><div class="wd">Läs in det som fattas på Komvux eller gå en allmän kurs på folkhögskola (då söker du i urvalsgrupp BF).</div></div><span></span></div>';
    if (W.beh.length) h += secH('🧱', 'linear-gradient(135deg,var(--pink),var(--orange))', 'Steg 1 · Bli behörig', 'Totalt ' + W.beh.reduce((s, w) => s + Number(w.tags[1][1].replace(/\D/g, '')), 0) + ' poäng – ungefär ' + W.beh.reduce((s, w) => s + Number(w.tags[0][1].replace(/\D/g, '')), 0) + ' veckor på heltid. Läser du in kurser söker du i urvalsgrupp BII.') + W.beh.map(workoutHTML).join('');
    else if (!W.noExam) h += secH('✅', 'linear-gradient(135deg,var(--teal),var(--lime))', 'Steg 1 · Behörighet', 'Klart! Du uppfyller kraven' + ((p.krav || []).length ? ' (' + p.krav.map(t => M.REQ[t] ? M.REQ[t].label : t).join(', ') + ')' : '') + '.');

    if (gap !== null && gap > 0) {
      if (e.direct) h += secH('📈', 'linear-gradient(135deg,var(--sky),var(--accent))', 'Steg 2 · Höj meritvärdet', fmt(gap) + ' poäng kvar') + '<div class="card small">Byt till <b>kurs för kurs</b> under 📚 Mina betyg så räknar vi ut exakt vilka kurser du ska höja.</div>';
      else {
        h += secH('📈', 'linear-gradient(135deg,var(--sky),var(--accent))', 'Steg 2 · Höj meritvärdet', 'Välj den väg som passar dig – eller kombinera.');
        if (W.grade.length) h += '<div class="route"><h3>🅰️ Höj betyg <span class="tag gain">→ ' + fmt(W.gradeMv) + (W.gradeMv >= routeTarget ? ' ✓ når gränsen' : '') + '</span></h3><p class="small muted">Kurserna som ger mest effekt först. Du söker i BII med det nya värdet (och i BI med det gamla).</p>' + W.grade.map(workoutHTML).join('') + '</div>';
        if (W.merit.length) h += '<div class="route"><h3>🅱️ Meritkurser <span class="tag gain">→ ' + fmt(W.meritMv) + (W.meritMv >= routeTarget ? ' ✓ når gränsen' : '') + '</span></h3><p class="small muted">Nya kurser som ger meritpoäng (max 2,5 totalt).</p>' + W.merit.map(workoutHTML).join('') + '</div>';
        const best = Math.max(W.gradeMv || 0, W.meritMv || 0);
        if (best < routeTarget) h += '<div class="card small">💡 <b>Ärligt läge:</b> även med de här passen landar du runt ' + fmt(best) + '. Satsa extra på <b>högskoleprovet</b> och kolla alternativen nedan – det är ingen skam att ta en omväg!</div>';
      }
    }
    h += secH('🏁', 'linear-gradient(135deg,var(--orange),var(--pink))', 'Steg ' + (gap > 0 ? 3 : 2) + ' · Extra chanser & ansökan', '') + extra.map(workoutHTML).join('');

    // Plan B
    const others = g.progs.filter(x => x !== p).map(x => Object.assign({ p: x }, classifyProgram(x))).filter(x => ['in', 'near'].includes(x.cls.status)).slice(0, 6);
    const similar = S.programs.filter(x => (x.kategori || '') === (p.kategori || '') && progKey(x.namn) !== g.key).map(x => Object.assign({ p: x }, classifyProgram(x))).filter(x => x.cls.status === 'in')
      .sort((a, b) => (cutVal(b.p) ?? 0) - (cutVal(a.p) ?? 0)).slice(0, 6);
    if (others.length || similar.length) {
      h += secH('🔀', 'linear-gradient(135deg,var(--accent),var(--sky))', 'Plan B', 'Bra reservalternativ att lägga under ditt förstahandsval');
      const altCard = x => '<div class="alt"><div class="an">' + esc(x.p.namn) + '</div><div class="ao">' + esc(x.p.larosate) + ' · 📍 ' + esc(x.p.ort || '') + '</div><div class="tags" style="margin-top:6px"><span class="badge ' + STATUS[x.cls.status][1] + '">' + STATUS[x.cls.status][0] + '</span> <span class="tag">BI ' + cutTxt(x.p.BI) + '</span></div>' +
        '<button class="b" data-setgoal="' + esc(x.p.kod) + '">🎯 Gör till mitt mål</button></div>';
      if (others.length) h += '<p class="small"><b>Samma ämne – andra orter och varianter:</b></p><div class="alt-grid">' + others.map(altCard).join('') + '</div>';
      if (similar.length) h += '<p class="small" style="margin-top:12px"><b>Liknande utbildningar du kommer in på idag:</b></p><div class="alt-grid">' + similar.map(altCard).join('') + '</div>';
    }

    // Märken
    const badges = [
      ['🎯', 'Mål satt', true], ['📚', 'Betyg ifyllda', hasGrades()], ['🧱', 'Behörig', eligible], ['✍️', 'HP-gränsen', !!hpOk],
      ['🏁', 'Över gränsen', cls.status === 'in'], ['💬', 'Pratat med SYV', !!S.goal.done.syv], ['📨', 'Ansökt', !!S.goal.done.apply], ['🔥', 'Halva planen', ringPlan >= 50],
    ];
    const seenB = Array.isArray(S.goal.badges) ? S.goal.badges : [];
    const fresh = badges.filter(b => b[2] && !seenB.includes(b[1])).map(b => b[1]);
    h += secH('🏅', 'linear-gradient(135deg,var(--orange),#ffd23f)', 'Dina märken', badges.filter(b => b[2]).length + ' av ' + badges.length + ' upplåsta') +
      '<div class="badges">' + badges.map(b => '<div class="bdg ' + (b[2] ? 'got' : 'locked') + (fresh.includes(b[1]) ? ' new' : '') + '"><span class="bi">' + b[0] + '</span>' + b[1] + '</div>').join('') + '</div>' +
      '<p class="small muted" style="margin-top:14px">Gränserna är från ' + esc(p.termin || 'förra året') + ' och ändras varje år. Behörighetskraven är typiska – kontrollera alltid på <a href="https://www.antagning.se/" target="_blank" rel="noopener">antagning.se</a>.</p>';

    v.innerHTML = goalAlertHTML(p) + h;
    fillPlaceSel();
    const anim = planAnim && !reduceMotion(); planAnim = false;
    if (anim) v.classList.add('enter'); else v.classList.remove('enter');
    requestAnimationFrame(() => requestAnimationFrame(() => {
      v.querySelectorAll('.ring').forEach(r => { r.style.strokeDashoffset = r.dataset.off; });
      if (anim) {
        v.querySelectorAll('.stat .v[data-n]').forEach(el => countUp(el, Number(el.dataset.n)));
        v.querySelectorAll('.meter .fill[data-w]').forEach(el => { el.style.width = el.dataset.w + '%'; });
        v.querySelectorAll('.meter .me[data-l]').forEach(el => { el.style.left = el.dataset.l + '%'; });
      }
    }));
    // Milstolpar i planen (25/50/75/100 %) – en tydlig topp när man passerar dem
    if (lastRingPlan !== null && ringPlan > lastRingPlan) {
      const ms = [[100, '🏆 <b>Hela planen klar!</b> Du har gjort allt du kan – nu är det dags att söka.'], [75, '⚡ <b>Tre fjärdedelar klart!</b> Slutspurten är här.'], [50, '🔥 <b>Halvvägs!</b> Härifrån går det bara snabbare.'], [25, '🚀 <b>En fjärdedel klar!</b> Du har fått upp farten.']];
      const hit = ms.find(m => lastRingPlan < m[0] && ringPlan >= m[0]);
      if (hit) { setTimeout(() => toast(hit[1], 'big'), 650); if (hit[0] >= 50) setTimeout(() => confetti(hit[0] === 100 ? 90 : 40), 300); }
    }
    lastRingPlan = ringPlan;
    if (fresh.length) {
      S.goal.badges = badges.filter(b => b[2]).map(b => b[1]); save();
      fresh.slice(0, 2).forEach((n, i) => { const b = badges.find(x => x[1] === n); setTimeout(() => toast('<span class="ti">' + b[0] + '</span><div><b>Nytt märke upplåst!</b><span>' + esc(n) + '</span></div>', 'badge'), 900 + i * 700); });
    }
    if (cls.status === 'in' && S.goal.celebrated !== p.kod) {
      S.goal.celebrated = p.kod; save(); confetti();
      setTimeout(() => toast('🏆 <b>Du är över gränsen!</b> Med förra årets siffror hade du kommit in på ' + esc(p.namn) + '.', 'big'), 400);
    }
  }
  $('#planView').addEventListener('change', e => {
    const id = e.target.dataset.wid; if (!id) return;
    const checked = e.target.checked;
    if (checked) S.goal.done[id] = true; else delete S.goal.done[id];
    save(); const y = window.scrollY; renderPlan(); window.scrollTo({ top: y });
    if (!checked) return;
    // Belöning direkt där man klickade: gnistor, +1, beröm och en puls i ringarna
    const box = $('#planView').querySelector('.check[data-wid="' + (window.CSS && CSS.escape ? CSS.escape(id) : id) + '"]');
    if (box) {
      const r = box.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      burst(cx, cy, 20); floatText(cx, cy - 10, '+1 ✓');
      const card = box.closest('.workout'); if (card) card.classList.add('just-done');
    }
    const rings = $('#planView .rings'); if (rings) { rings.classList.remove('pulse'); void rings.offsetWidth; rings.classList.add('pulse'); }
    const left = $('#planView').querySelectorAll('.journey .seg:not(.done):not(.goal)').length;
    toast('<span class="ti">✅</span><div><b>' + pick(PRAISE) + '</b><span>' + (left ? (left === 1 ? 'Bara 1 steg kvar!' : left + ' steg kvar till mål') : 'Alla steg klara!') + '</span></div>', 'good');
  });
  $('#planView').addEventListener('click', e => {
    const b = e.target.closest('[data-setgoal]'); if (!b) return;
    const p = S.programs.find(x => x.kod === b.dataset.setgoal); if (!p) return;
    goalGroups(); S.goal.key = progKey(p.namn); S.goal.kod = p.kod; S.goal.variant = ''; S.goal.done = {}; S.goal.badges = []; lastRingPlan = null; planAnim = true; save(); renderPlan(); window.scrollTo({ top: 0, behavior: 'smooth' });
  });
  function confetti(n) {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (document.documentElement.dataset.style === 'pro') return; // proffsigt tema: ingen konfetti
    const cols = ['#ff3d8b', '#8d5cff', '#22e3b6', '#ff8a3d', '#27d3ff', '#ffd23f'];
    for (let i = 0; i < (n || 60); i++) {
      const s = document.createElement('span'); s.className = 'confetti';
      s.style.left = Math.random() * 100 + 'vw'; s.style.background = cols[i % cols.length];
      s.style.animationDelay = Math.random() * .6 + 's'; s.style.animationDuration = 2 + Math.random() * 1.5 + 's';
      document.body.appendChild(s); setTimeout(() => s.remove(), 4200);
    }
  }

  // ---------------- Live: behörighetskrav från Skolverkets databas ----------------
  // krav-live.json och krav-feed.json uppdateras automatiskt av GitHub Actions (tools/check-krav.ps1) var 6:e timme.
  function relTime(iso) {
    const t = Date.parse(iso); if (isNaN(t)) return '';
    const m = Math.round((Date.now() - t) / 60000);
    if (m < 2) return 'nyss'; if (m < 60) return 'för ' + m + ' min sedan';
    const h = Math.round(m / 60); if (h < 24) return 'för ' + h + ' tim sedan';
    const d = Math.round(h / 24); return d === 1 ? 'i går' : 'för ' + d + ' dagar sedan';
  }
  const kravLabel = t => (M.REQ[t] ? M.REQ[t].label.replace(/ \(.*\)$/, '') : t);
  const progByKod = kod => S.programs.find(p => p.kod === kod);
  /** Ändringar för det program man siktar på som man inte har sett än. */
  const recentCut = () => new Date(Date.now() - 45 * 864e5).toISOString().slice(0, 10);
  const goalChanges = p => p ? FEED.filter(c => c.kod === p.kod && c.d > (S.goal.feedSeen || '') && c.d >= recentCut()) : [];
  function goalAlertHTML(p) {
    const ch = goalChanges(p); if (!ch.length) return '';
    const c = ch[0];
    const add = c.to.filter(t => !c.from.includes(t)), rem = c.from.filter(t => !c.to.includes(t));
    return '<div class="card feed-alert" role="status"><span class="fa-i">📡</span><div><b>Behörighetskraven för ditt mål har ändrats</b>' +
      '<div class="small">' + esc(p.namn) + ', ' + esc(p.larosate) + ' (gäller ' + esc(c.term) + '): ' +
      (add.length ? 'nytt krav på <b>' + add.map(kravLabel).map(esc).join(', ') + '</b>' : '') + (add.length && rem.length ? ' · ' : '') +
      (rem.length ? 'krävs inte längre: ' + rem.map(kravLabel).map(esc).join(', ') : '') + '. Planen nedan är uppdaterad.</div></div>' +
      '<button class="b" type="button" data-act="feed-seen">Okej</button></div>';
  }
  function feedItemHTML(c) {
    const p = progByKod(c.kod);
    const add = c.to.filter(t => !c.from.includes(t)), rem = c.from.filter(t => !c.to.includes(t));
    return '<li class="feed-item"><span class="fd">' + esc(c.d.slice(5).replace('-', '/')) + '</span><div><b>' + esc(p ? p.namn : c.kod) + '</b>' +
      '<span class="small muted"> · ' + esc(p ? p.larosate : '') + ' · ' + esc(c.kod) + ' · gäller ' + esc(c.term) + '</span>' +
      '<div class="feed-diff">' + add.map(t => '<i class="fdi add">+ ' + esc(kravLabel(t)) + '</i>').join('') + rem.map(t => '<i class="fdi rem">− ' + esc(kravLabel(t)) + '</i>').join('') + '</div></div></li>';
  }
  function renderFeed() {
    const box = $('#kravFeed'); if (!box) return;
    if (!LIVE) { box.innerHTML = ''; return; }
    const n = Object.values(LIVE.programs || {}).filter(v => Array.isArray(v[0])).length;
    const mine = targetProgram();
    const list = FEED.slice(0, 8);
    box.innerHTML = '<div class="card feed"><div class="feed-h"><span class="live-dot" aria-hidden="true"></span><h2>Live: ändrade behörighetskrav</h2>' +
      '<span class="small muted">Vi kontrollerar ' + n + ' program mot Skolverkets databas automatiskt var 6:e timme · senast ' + esc(relTime(LIVE.checked)) + '</span></div>' +
      (list.length ? '<ul class="feed-list">' + list.map(feedItemHTML).join('') + '</ul>'
        : '<p class="small muted" style="margin:8px 0 0">Inga ändrade krav upptäckta ännu. När ett lärosäte ändrar kraven för ett program syns det här – och i din plan om det gäller ditt mål.</p>') +
      (mine && mine.kravLive && mine.kravLive.parsed ? '<p class="small" style="margin:10px 0 0">🎯 Ditt mål, <b>' + esc(mine.namn) + '</b>: ' + (mine.krav.length ? mine.krav.map(kravLabel).map(esc).join(', ') : 'bara grundläggande behörighet') + ' <span class="muted">(gäller ' + esc(mine.kravLive.term) + ')</span></p>' : '') +
      '<p class="small muted" style="margin:8px 0 0">Källa: <a href="https://www.skolverket.se/om-skolverket/oppna-data/api-for-utbildningstillfallen-susa-navet" target="_blank" rel="noopener">Susa-navet</a> (uppgifter från lärosätena via UHR). Kontrollera alltid på antagning.se innan du söker.</p></div>';
  }
  async function loadLive(first) {
    try {
      const opt = { cache: 'no-cache' }; // frågar servern varje gång men laddar bara ner filen om den ändrats (ETag)
      const [l, f] = await Promise.all([fetch('krav-live.json', opt).then(r => r.ok ? r.json() : null), fetch('krav-feed.json', opt).then(r => r.ok ? r.json() : null)]);
      if (!l || !l.programs) return;
      const newer = !LIVE || l.checked !== LIVE.checked;
      const before = FEED.length ? FEED[0].d + FEED[0].kod : '';
      LIVE = l; FEED = (f && Array.isArray(f.changes)) ? f.changes.filter(c => c && c.kod && Array.isArray(c.from) && Array.isArray(c.to)) : [];
      if (!newer) return;
      rebuildPrograms(); renderResult();
      if (S.tab === 'chanser') renderPrograms();
      if (S.tab === 'plan') rerenderPlanKeepScroll();
      if (S.tab === 'mal') renderGoal();
      renderFeed();
      const mine = goalChanges(targetProgram());
      if (mine.length && (first || (FEED.length && FEED[0].d + FEED[0].kod !== before))) toast('<span class="ti">📡</span><div><b>Kraven för ditt mål har ändrats</b><span>Se Min plan</span></div>', 'badge');
      else if (!first && FEED.length && FEED[0].d + FEED[0].kod !== before) toast('<span class="ti">📡</span><div><b>Nya ändringar i behörighetskrav</b><span>Se Alla program</span></div>', 'good');
    } catch (e) { /* offline eller filen saknas – appen fungerar som vanligt */ }
  }
  document.addEventListener('click', e => {
    if (e.target.closest('[data-act="feed-seen"]')) { S.goal.feedSeen = new Date().toISOString().slice(0, 10); save(); rerenderPlanKeepScroll(); }
  });
  setInterval(() => { if (!document.hidden) loadLive(false); }, 15 * 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && LIVE && Date.now() - Date.parse(LIVE.checked) > 6 * 3600000) loadLive(false); });

  // ---------------- Inställningar ----------------
  const THEME_KEY = 'hogskolevagen-theme';
  const getTheme = () => { try { return localStorage.getItem(THEME_KEY) || 'dark'; } catch (e) { return 'dark'; } };
  function applyTheme() {
    const t = getTheme();
    const pro = t === 'pro';
    const light = pro || t === 'light' || (t === 'auto' && window.matchMedia && matchMedia('(prefers-color-scheme: light)').matches);
    const de = document.documentElement;
    de.dataset.theme = light ? 'light' : 'dark';
    if (pro) de.dataset.style = 'pro'; else delete de.dataset.style;
    const mc = document.querySelector('meta[name="theme-color"]'); if (mc) mc.content = pro ? '#1d4f91' : light ? '#f6f3ff' : '#0b0819';
  }
  if (window.matchMedia) matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => { if (getTheme() === 'auto') applyTheme(); });
  applyTheme();

  const SYS = M.GRADE_SYSTEMS;
  const sysName = k => SYS[k].label;
  const valTxt = g => M.isSiffer(g) ? fmt(M.GRADE_VALUE[g]) : fmt(M.GRADE_VALUE[g], M.GRADE_VALUE[g] % 1 ? 1 : 0);
  let cv = { from: 'af', g: 'C', avg: '' };
  const setModal = $('#settingsModal'), setBox = $('#setBox');
  const otherSysRows = () => S.rows.filter(r => r.grade && !(M.COURSE[r.id] || {}).ga && M.systemOf(r.grade) !== S.settings.gradeSys);

  function convHTML() {
    const others = Object.keys(SYS).filter(k => k !== cv.from);
    return '<div class="cv-chips" role="group" aria-label="Välj betyg">' + SYS[cv.from].grades.map(g => '<button type="button" class="gchip" data-cv-g="' + g + '" aria-pressed="' + (g === cv.g) + '">' + g + '</button>').join('') + '</div>' +
      '<div class="cv-out"><div class="cv-card from"><span>' + sysName(cv.from) + '</span><b>' + esc(cv.g) + '</b><i>värde ' + valTxt(cv.g) + '</i></div><div class="cv-arrow" aria-hidden="true">→</div>' +
      others.map(k => { const r = M.convertGrade(cv.g, k); return '<div class="cv-card"><span>' + sysName(k) + '</span><b>≈ ' + esc(r) + '</b><i>värde ' + valTxt(r) + '</i></div>'; }).join('') + '</div>';
  }
  function convTable() {
    const rows = SYS.af.grades.map(g => '<tr><td><b>' + g + '</b></td><td class="num">' + valTxt(g) + '</td><td>' + M.convertGrade(g, 'mvg') + '</td><td>' + M.convertGrade(g, 'siffer') + '</td></tr>').join('');
    return '<table class="cv-table"><thead><tr><th>A–F</th><th class="num">Värde</th><th>≈ IG–MVG</th><th>≈ 1–5</th></tr></thead><tbody>' + rows + '</tbody></table>';
  }
  function avgOut(v) {
    const n = parseFloat(String(v).replace(',', '.'));
    if (isNaN(n) || n < 1 || n > 5) return '<span class="muted">Skriv ett medelbetyg mellan 1,00 och 5,00</span>';
    const jt = M.sifferToJt(n);
    const near = SYS.af.grades.reduce((b, x) => Math.abs(M.GRADE_VALUE[x] - jt) < Math.abs(M.GRADE_VALUE[b] - jt) ? x : b);
    return 'Jämförelsetal <b class="cv-big">' + fmt(jt) + '</b> <span class="muted">av 20,00 – ungefär som ett snitt på ' + near + '</span>';
  }
  function renderSettings() {
    const acc = window.Account, u = acc && acc.user && acc.user();
    const accHTML = !acc || !acc.isConfigured() ? '<p class="small muted">Inloggning är inte aktiverad på den här sidan. Allt sparas i din webbläsare.</p>'
      : u ? '<div class="set-acc"><span class="av">' + esc(((u.email || '?')[0] || '?').toUpperCase()) + '</span><div><b>' + esc(u.email || 'Inloggad') + '</b><span class="small muted">Dina betyg och din plan sparas på kontot.</span></div></div><div class="row"><button class="b" type="button" data-set="account">Hantera konto</button></div>'
      : '<p class="small">Du är inte inloggad. Logga in så sparas dina betyg och din plan på ditt konto – och följer med till mobilen.</p><div class="row"><button class="b primary" type="button" data-set="account">Logga in / skapa konto</button></div>';
    const n = otherSysRows().length, cur = S.settings.gradeSys;
    const th = getTheme();
    setBox.innerHTML = '<button class="set-x" type="button" data-set="close" aria-label="Stäng">✕</button><h2 id="setTitle">Inställningar</h2>' +
      '<section class="set-sec"><h3>👤 Konto</h3>' + accHTML +
        '<div class="row set-data"><button class="b" type="button" data-set="export">⬇️ Ladda ner mina data</button><button class="b danger" type="button" data-set="wipe">🗑️ Radera data på den här enheten</button></div><div class="set-msg small" id="setWipe"></div></section>' +
      '<section class="set-sec"><h3>🅰️ Mitt betygssystem</h3><p class="small muted">Välj vilket system dina gymnasiebetyg är i. Betygslistan under <i>Mina betyg</i> visar då rätt betyg.</p>' +
        '<div class="seg3" role="radiogroup" aria-label="Betygssystem">' + Object.keys(SYS).map(k => '<button type="button" role="radio" aria-checked="' + (k === cur) + '" data-sys="' + k + '"><b>' + SYS[k].label + '</b><span>' + SYS[k].desc + '</span></button>').join('') + '</div>' +
        (n ? '<div class="set-note"><span>Du har <b>' + n + '</b> betyg i ett annat system. Vill du omvandla dem till ' + sysName(cur) + '? <span class="muted">(ungefärligt)</span></span><button class="b primary" type="button" data-set="convert">Omvandla</button></div>' : '') +
        (cur === 'siffer' ? '<p class="small muted">Med sifferbetyg räknas medelbetyget om till skalan 0–20 med UHR:s tabell. Sifferbetyg ger inga meritpoäng.</p>' : cur === 'mvg' ? '<p class="small muted">IG = 0, G = 10, VG = 15, MVG = 20 – samma skala som A–F, så meritvärdet räknas exakt.</p>' : '') + '</section>' +
      '<section class="set-sec"><h3>🔄 Betygskonverterare</h3><div class="seg3 small-seg" role="radiogroup" aria-label="Konvertera från">' + Object.keys(SYS).map(k => '<button type="button" role="radio" aria-checked="' + (k === cv.from) + '" data-cv-from="' + k + '"><b>Från ' + SYS[k].label + '</b></button>').join('') + '</div>' +
        '<div id="cvBox">' + convHTML() + '</div>' +
        '<label class="f cv-avg">Medelbetyg i 1–5-systemet<input id="cvAvg" type="text" inputmode="decimal" placeholder="t.ex. 3,8" value="' + esc(cv.avg) + '"></label><div class="cv-avg-out" id="cvAvgOut" aria-live="polite">' + avgOut(cv.avg) + '</div>' +
        '<details class="cv-more"><summary class="link">Visa hela tabellen och hur det räknas</summary>' + convTable() +
        '<p class="small muted">Värdena är de UHR använder vid antagning: A 20 · B 17,5 · C 15 · D 12,5 · E 10 · F 0, och IG 0 · G 10 · VG 15 · MVG 20. Ett <b>medelbetyg</b> i 1–5 förs över med UHR:s officiella tabell (UHRFS 2013:1, bilaga 4), t.ex. 3,00 → 12,66 och 4,00 → 16,99. ' +
        'Att översätta <i>ett enskilt</i> betyg mellan systemen är bara ungefärligt – systemen mäter olika saker (1–5 var relativa betyg).</p></details></section>' +
      '<section class="set-sec"><h3>🎨 Tema</h3><div class="seg3 seg4" role="radiogroup" aria-label="Tema">' +
        [['dark', '🌙', 'Mörkt'], ['light', '☀️', 'Ljust'], ['pro', '🏛️', 'Proffsigt'], ['auto', '🖥️', 'Som enheten']].map(([k, i, l]) => '<button type="button" role="radio" aria-checked="' + (k === th) + '" data-theme-set="' + k + '"><b>' + i + ' ' + l + '</b></button>').join('') + '</div></section>';
  }
  function openSettings() { renderSettings(); setModal.classList.remove('hidden'); setTimeout(() => { const f = setBox.querySelector('[aria-checked="true"]'); if (f) f.focus(); }, 30); }
  function closeSettings() { setModal.classList.add('hidden'); const b = $('#settingsBtn'); if (b) b.focus(); }
  function refreshAll() { evalCache.clear(); save(); renderCourses(); renderResult(); showTab(S.tab || 'betyg'); }
  $('#settingsBtn').addEventListener('click', openSettings);
  document.addEventListener('click', e => { if (e.target.closest('[data-open-settings]')) openSettings(); });
  setModal.addEventListener('click', e => {
    if (e.target === setModal) return closeSettings();
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.set === 'close') closeSettings();
    else if (t.dataset.set === 'account') { closeSettings(); window.Account.open(); }
    else if (t.dataset.set === 'export') {
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(exportState(), null, 2)], { type: 'application/json' }));
      a.download = 'vagen-till-hogskolan.json'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } else if (t.dataset.set === 'wipe') {
      const m = $('#setWipe');
      m.innerHTML = 'Det här tar bort betyg, mål och plan från den här webbläsaren. ' + (window.Account && window.Account.user && window.Account.user() ? 'Det som finns sparat på ditt konto finns kvar. ' : '') + '<button class="b danger" type="button" data-set="wipe-yes">Ja, radera</button> <button class="b" type="button" data-set="wipe-no">Avbryt</button>';
    } else if (t.dataset.set === 'wipe-yes') clearState();
    else if (t.dataset.set === 'wipe-no') $('#setWipe').innerHTML = '';
    else if (t.dataset.sys) { S.settings.gradeSys = t.dataset.sys; refreshAll(); renderSettings(); toast('<span class="ti">🅰️</span><div><b>Betygssystem: ' + sysName(t.dataset.sys) + '</b><span>' + SYS[t.dataset.sys].desc + '</span></div>', 'good'); }
    else if (t.dataset.set === 'convert') {
      const rows = otherSysRows(); rows.forEach(r => { r.grade = M.convertGrade(r.grade, S.settings.gradeSys) || r.grade; });
      refreshAll(); renderSettings(); toast('<span class="ti">🔄</span><div><b>' + rows.length + ' betyg omvandlade</b><span>Kolla gärna att de stämmer med ditt betygsdokument</span></div>', 'good');
    } else if (t.dataset.cvFrom) { cv.from = t.dataset.cvFrom; cv.g = M.convertGrade(cv.g, cv.from); renderSettings(); setBox.querySelector('[data-cv-from="' + cv.from + '"]').focus(); }
    else if (t.dataset.cvG) { cv.g = t.dataset.cvG; $('#cvBox').innerHTML = convHTML(); setBox.querySelector('[data-cv-g="' + cv.g + '"]').focus(); }
    else if (t.dataset.themeSet) { try { localStorage.setItem(THEME_KEY, t.dataset.themeSet); } catch (e) { /* */ } applyTheme(); renderSettings(); setBox.querySelector('[data-theme-set="' + t.dataset.themeSet + '"]').focus(); }
  });
  setModal.addEventListener('input', e => { if (e.target.id === 'cvAvg') { cv.avg = e.target.value; $('#cvAvgOut').innerHTML = avgOut(cv.avg); } });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !setModal.classList.contains('hidden')) closeSettings(); });

  // ---------------- Start ----------------
  applyMode(); renderTokenChecks(); renderCourses(); renderResult(); renderBanner(); showTab(S.tab || 'betyg');
  loadLive(true);

  // Exponera för test/felsökning
  // Konto/synk (account.js): läsa och ersätta det sparade läget, och få veta när något sparas.
  const hasUserData = () => S.rows.length > 0 || !!S.goal.key || !!S.goal.name || !!S.hp || S.userPrograms.length > 0 || !!S.direct.jt;
  const importState = o => { localStorage.setItem(KEY, JSON.stringify(o || {})); location.reload(); };
  const clearState = () => { localStorage.removeItem(KEY); location.reload(); };
  window.App = { state: () => S, evalProgram, classifyProgram, parseCSVPrograms, parseUHRText, parseKrav, exportState, importState, clearState, hasUserData, onSave: f => saveHooks.push(f), firstName };
})();

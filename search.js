/* =====================================================================
   search.js – smart sökning bland utbildningar
   - förstår förkortningar och vardagsord (indek, civing, ssk, …)
   - tål stavfel (trigram-likhet)
   - gissar område och typiska behörighetskrav för importerade program
   ===================================================================== */
(function (global) {
  'use strict';

  /** Förkortningar / vardagsord → vad de brukar heta i antagningen. */
  const SYNONYMS = {
    indek: ['industriell ekonomi'], 'i-programmet': ['industriell ekonomi'], ipro: ['industriell ekonomi'], ekonomiingenjör: ['industriell ekonomi'],
    civing: ['civilingenjör'], 'civ ing': ['civilingenjör'], civ: ['civilingenjör'], ingenjör: ['civilingenjör', 'högskoleingenjör'], hing: ['högskoleingenjör'],
    data: ['datateknik', 'datavetenskap'], dataingenjör: ['datateknik'], it: ['informationsteknik', 'systemvetenskap', 'datavetenskap'], programmering: ['datavetenskap', 'datateknik', 'systemvetenskap'],
    ai: ['artificiell intelligens', 'datavetenskap', 'maskininlärning'], spel: ['spelutveckling', 'datorspel'], webb: ['webbutveckling', 'systemvetenskap'],
    ssk: ['sjuksköterska'], sjuksyrra: ['sjuksköterska'], sjukis: ['sjuksköterska'], läkare: ['läkarprogrammet'], doktor: ['läkarprogrammet'], tandis: ['tandläkar'], tandläkare: ['tandläkar'],
    sjukgymnast: ['fysioterapeut'], fysio: ['fysioterapeut'], veterinär: ['veterinär'], apotek: ['apotekar', 'receptarie'], farmaceut: ['apotekar', 'receptarie'],
    psyk: ['psykolog'], psykologi: ['psykolog'], jurist: ['juristprogrammet', 'rättsvetenskap'], juridik: ['juristprogrammet', 'rättsvetenskap'], advokat: ['juristprogrammet'], polis: ['polis'],
    socionom: ['socionom'], kurator: ['socionom'], ekonom: ['ekonomprogrammet', 'civilekonom'], civek: ['civilekonom'], ekonomi: ['ekonom', 'företagsekonomi'], finans: ['finansiell ekonomi', 'ekonom'],
    lärare: ['lärarprogrammet', 'grundlärar', 'ämneslärar', 'förskollärar'], fritids: ['grundlärarprogrammet, fritidshem'], förskola: ['förskollärar'], idrottslärare: ['ämneslärar idrott'],
    arkitekt: ['arkitekt'], landskap: ['landskapsarkitekt'], basår: ['basår'], bas: ['basår'], kemi: ['kemi'], biologi: ['biologi'], fysik: ['fysik', 'teknisk fysik'], medicin: ['läkarprogrammet', 'biomedicin'],
    journalist: ['journalistik'], design: ['design'], media: ['medie'], kommunikation: ['kommunikation'], hr: ['personal', 'arbetsliv'], logistik: ['logistik'], bygg: ['byggteknik', 'byggingenjör'], maskin: ['maskinteknik'], el: ['elektroteknik'],
  };

  /** Ordning spelar roll: första matchande regel vinner. */
  const CATEGORY_RULES = [
    [/basår|bastermin|behörighetsgivande/, 'Basår'],
    [/industriell|ingenjör|teknik|data|system|informatik|programvar|mjukvar|elektro|maskin|bygg|energi|spel|ai\b|artificiell|teknisk fysik|matematik/, 'Teknik & data'],
    [/läkar|tandläk|tandhyg|veterinär|apotek|recept|sjuksköt|barnmorsk|fysioter|arbetster|biomedicin|röntgen|audionom|dietist|logoped|optiker|ortoped|psykoterap|folkhälsa|vård/, 'Vård & medicin'],
    [/lärar|pedagog|förskol|fritidshem/, 'Lärare'],
    [/ekonom|finans|handel|marknad|redovis|företag|nationalekonomi/, 'Ekonomi'],
    [/psykolog|socionom|socialt|jurist|rätts|juridik|statsvetenskap|samhäll|kriminolog|beteende|personal|polis|internationella relation|freds/, 'Samhälle & beteende'],
  ];

  /** Typiska områdesbehörigheter efter programtyp (kontrollera alltid på antagning.se). */
  const KRAV_RULES = [
    [/basår|bastermin/, []],
    [/civilingenjör|civ\.?ing/, ['Fy2', 'Ke1', 'Ma4']],
    [/högskoleingenjör|ingenjörsprogram/, ['Fy1', 'Ke1', 'Ma3c']],
    [/läkar|tandläkar|veterinär/, ['Bi2', 'Fy2', 'Ke2', 'Ma4']],
    [/apotekar|receptarie/, ['Bi2', 'Fy1', 'Ke2', 'Ma4']],
    [/fysioterapeut/, ['Bi1', 'Fy1', 'Ke1', 'Ma2']],
    [/sjuksköterska|arbetsterapeut|logoped|biomedicinsk/, ['Ma2', 'Nk1b', 'Sh1b']],
    [/psykolog/, ['Ma2', 'Sh1b']],
    [/jurist|rättsvetenskap/, ['Hi1b', 'Sh1b']],
    [/civilekonom|ekonomprogram|ekonomie|företagsekonomi|finansiell ekonomi/, ['Ma3b', 'Sh1b']],
    [/socionom|socialt arbete/, ['Sh1b']],
    [/grundlärar/, ['Ma2', 'Nk1b', 'Sh1b']],
    [/förskollärar/, ['Nk1b', 'Sh1b']],
    [/systemvetenskap|informatik/, ['Ma2']],
    [/arkitekt/, ['Fy1', 'Ma3b']],
    [/datavetenskap|datateknik|kandidat.*data/, ['Ma3c']],
  ];

  const fold = s => String(s || '').replace(/[­​]/g, '').toLowerCase().replace(/[éè]/g, 'e').replace(/ü/g, 'u');
  /** Enkel stam: "sjuksköterska"/"sjuksköterske", "psykologprogrammet" → "psykolog". */
  const stem = w => { w = w.replace(/(programmet|programmen|program|utbildningen|utbildning)$/, ''); return w.length > 5 ? w.replace(/(orna|erna|arna|en|et|na|or|er|ar|a|e)$/, '') : w; };
  const plain = s => fold(s).replace(/å|ä/g, 'a').replace(/ö/g, 'o').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  const grams = s => { const t = '  ' + plain(s).replace(/ /g, '  ') + ' '; const g = new Set(); for (let i = 0; i < t.length - 2; i++) g.add(t.slice(i, i + 3)); return g; };
  function dice(a, b) { const A = grams(a), B = grams(b); if (!A.size || !B.size) return 0; let n = 0; A.forEach(x => { if (B.has(x)) n++; }); return 2 * n / (A.size + B.size); }

  /** Sökordet plus det synonymerna säger att det kan heta. */
  function expand(q) {
    const f = fold(q).trim(); if (!f) return [];
    const out = [f]; const oneWord = !/\s/.test(f);
    Object.keys(SYNONYMS).forEach(k => {
      // Exakt ord, eller ett nästan färdigskrivet ord ("sjukgym" → "sjukgymnast").
      if (f === k || (oneWord && f.length >= 4 && k.startsWith(f) && k.length - f.length <= 4)) SYNONYMS[k].forEach(s => { if (!out.includes(s)) out.push(s); });
    });
    return out;
  }

  /** Poäng 0–100 för hur väl en text matchar ett (expanderat) sökord. */
  function scoreText(text, q) {
    const T = plain(text), Q = plain(q); if (!Q) return 0;
    if (T.includes(Q)) return Q.length >= 3 || T.split(' ').some(w => w.startsWith(Q)) ? 100 : 60;
    const qt = Q.split(' '), tt = T.split(' '), ts = tt.map(stem);
    const hits = qt.filter(w => { const s = stem(w); return tt.some((t, i) => t.startsWith(w) || (w.length >= 5 && t.includes(w)) || (s.length >= 4 && (ts[i] === s || ts[i].startsWith(s)))); }).length;
    if (hits === qt.length) return 85;
    const qs = qt.map(stem).join(' ');
    const fuzzy = Math.max(...ts.map(t => dice(t, qs)), ...ts.map((t, i) => i < ts.length - 1 ? dice(t + ' ' + ts[i + 1], qs) : 0));
    return Math.round(Math.max(hits / qt.length * 60, fuzzy * 75));
  }

  /**
   * Rankar objekt mot sökordet. getText(obj) ger texten som ska sökas i.
   * Returnerar [{item, score, via}] sorterat, bäst först.
   */
  function rank(items, q, getText) {
    const qs = expand(q); if (!qs.length) return [];
    return items.map(item => {
      const text = getText(item); let best = 0, via = '';
      qs.forEach((x, i) => { const s = scoreText(text, x) - (i ? 3 : 0); if (s > best) { best = s; via = i ? x : ''; } });
      return { item, score: best, via };
    }).filter(r => r.score > 0).sort((a, b) => b.score - a.score);
  }

  const guessCategory = name => { const f = fold(name); const r = CATEGORY_RULES.find(([re]) => re.test(f)); return r ? r[1] : null; };
  const guessCategories = q => { const set = []; expand(q).forEach(x => { const c = guessCategory(x); if (c && !set.includes(c)) set.push(c); }); return set; };
  const guessKrav = name => { const f = fold(name); const r = KRAV_RULES.find(([re]) => re.test(f)); return r ? r[1].slice() : null; };

  // ---------- Ämne: "Civilingenjör i industriell ekonomi" → "industriell ekonomi" ----------
  const GENERIC = new Set(('civilingenjörsutbildningen civilingenjörsutbildning civilingenjörsprogrammet civilingenjörsprogram civilingenjör civilingenjörer ' +
    'högskoleingenjörsutbildningen högskoleingenjörsutbildning högskoleingenjörsprogrammet högskoleingenjörsprogram högskoleingenjör ' +
    'ingenjörsprogrammet ingenjörsprogram ingenjörsutbildning kandidatprogrammet kandidatprogram kandidatutbildningen kandidatutbildning kandidat kandidatexamen ' +
    'programmet program utbildningen utbildning yrkesprogram masterprogram magisterprogram grundnivå avancerad nivå distans campus').split(' '));
  const EDGE = new Set(['i', 'inom', 'för', 'av', 'och', 'med', 'mot', 'på', 'the', 'in', 'of', 'program']);
  const SUFFIX = /(programmet|programmen|programet|utbildningen|utbildning)$/;
  /**
   * Ämneskärnan i ett programnamn.
   * Returnerar { key, label, changed } – key för gruppering (stammad, utan åäö),
   * label för visning, changed = true om ett ord kortades (t.ex. "läkarprogrammet" → "läkar").
   */
  function subjectCore(namn) {
    // Ortsangivelser ("… i Linköping", "… på distans") och "med reserverad plats …" hör inte till ämnet.
    const n0 = String(namn || '').replace(/[­​]/g, '').replace(/\s(i|på)\s[A-ZÅÄÖ][\wåäöÅÄÖ-]*$/, '').replace(/\smed reserverad plats.*$/i, '');
    let f = fold(n0).replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
    const parts = f.split(/\s+[-–—]\s+|\s*[:,;]\s*|\s+-(?=\S)|(?<=\S)-\s+/);
    let changed = false, words = [];
    const clean = part => {
      let w = part.replace(/\s(med\s)?inriktning(ar)?\s.*$/, '').replace(/\smed\sinriktning$/, '').split(' ').filter(x => x && !GENERIC.has(x));
      w = w.map(x => { if (x.length > 9 && SUFFIX.test(x)) { changed = true; return x.replace(SUFFIX, ''); } return x; });
      while (w.length && EDGE.has(w[0])) w.shift();
      while (w.length && EDGE.has(w[w.length - 1])) w.pop();
      return w;
    };
    for (let i = 0; i < parts.length; i++) {
      let w = clean(parts[i]);
      // "Tekniskt - naturvetenskapligt basår": ett ensamt adjektiv före bindestrecket hör ihop med nästa del.
      if (w.length === 1 && /(skt|igt|llt|isk|iska)$/.test(w[0]) && parts[i + 1]) w = w.concat(clean(parts[i + 1]));
      if (w.join('').length >= 3) { words = w; break; }
    }
    if (!words.length) return { key: plain(f), label: namn, changed: true };
    const key = words.map(x => stem(plain(x))).join(' ');
    const label = words.join(' ');
    return { key, label: label.charAt(0).toUpperCase() + label.slice(1), changed };
  }

  /** Kort etikett för examenstyp, t.ex. "Civilingenjör (5 år)". */
  function degreeLabel(examen, namn) {
    const s = fold(examen + ' ' + namn);
    if (/civilingenjör/.test(s)) return 'Civilingenjör · 5 år';
    if (/högskoleingenjör/.test(s)) return 'Högskoleingenjör · 3 år';
    if (/läkarexamen/.test(s)) return 'Läkare · 6 år';
    if (/juristexamen/.test(s)) return 'Jurist · 4,5 år';
    if (/psykologexamen/.test(s)) return 'Psykolog · 5 år';
    if (/civilekonom/.test(s)) return 'Civilekonom · 4 år';
    if (/sjuksköterskeexamen/.test(s)) return 'Sjuksköterska · 3 år';
    if (/lärarexamen/.test(s)) return 'Lärare';
    if (/kandidatexamen/.test(s)) return 'Kandidat · 3 år';
    if (/högskoleexamen/.test(s)) return 'Högskoleexamen · 2 år';
    if (/examen/.test(s)) return examen.replace(/\s*\(.*\)\s*/, '').trim();
    return '';
  }

  global.Search = { SYNONYMS, expand, rank, scoreText, guessCategory, guessCategories, guessKrav, plain, subjectCore, degreeLabel };
})(typeof window !== 'undefined' ? window : globalThis);

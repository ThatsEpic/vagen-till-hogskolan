/* =====================================================================
   engine.js – beräkningsmotor för meritvärde och behörighet (Gy11)
   Källa för reglerna: UHR/Antagning.se faktablad
   "För dig med examen från gymnasieskolan (Gy11)", uppdaterad mars 2022.
   Ingen DOM-kod här, så att samma kod kan testas i test.html.
   ===================================================================== */
(function (global) {
  'use strict';

  // ---- Betygsvärden (faktabladet, steg 1) --------------------------------
  // A–F (Gy11, 2011–). IG–MVG (kursplaner 1994–2011): 0/10/15/20 enligt UHRFS 2013:1 11 §.
  // 1–5 (äldre gymnasieskola): medelbetyget förs över till 0–20 med tabellen i bilaga 4 (UHRFS 2013:1, 16 §).
  // Värdena för enskilda 1–5-betyg nedan är tabellens värden för medelbetyget 1, 2, 3, 4, 5 (bara för jämförelse/visning).
  const GRADE_VALUE = { A: 20, B: 17.5, C: 15, D: 12.5, E: 10, F: 0, MVG: 20, VG: 15, G: 10, IG: 0, 5: 20, 4: 16.99, 3: 12.66, 2: 7.32, 1: 0.97 };
  const GRADE_SYSTEMS = {
    af: { label: 'A–F', desc: 'Gy11, från 2011', grades: ['A', 'B', 'C', 'D', 'E', 'F'] },
    mvg: { label: 'IG–MVG', desc: 'Kursbetyg 1994–2011', grades: ['MVG', 'VG', 'G', 'IG'] },
    siffer: { label: '1–5', desc: 'Sifferbetyg, före 1997', grades: ['5', '4', '3', '2', '1'] },
  };
  const PASSED = g => ['A', 'B', 'C', 'D', 'E', 'MVG', 'VG', 'G', '1', '2', '3', '4', '5'].includes(String(g));
  const FAILED = g => g === 'F' || g === 'IG';
  const isSiffer = g => /^[1-5]$/.test(String(g));
  const systemOf = g => Object.keys(GRADE_SYSTEMS).find(k => GRADE_SYSTEMS[k].grades.includes(String(g))) || null;
  // UHRFS 2013:1 bilaga 4: betygspoäng 1,00–5,00 (steg 0,01) → jämförelsetal, i hundradelar.
  const SIFFER_TABLE = [97,104,111,118,125,132,138,145,152,159,165,172,179,186,192,199,206,212,219,226,232,239,246,252,259,265,272,279,285,292,298,305,311,318,324,331,337,344,350,357,363,370,376,383,389,395,402,408,415,421,427,434,440,446,453,459,465,471,478,484,490,496,503,509,515,521,528,534,540,546,552,558,564,571,577,583,589,595,601,607,613,619,625,631,637,643,649,655,661,667,673,679,685,691,697,703,709,714,720,726,732,738,744,749,755,761,767,773,778,784,790,796,801,807,813,818,824,830,836,841,847,852,858,864,869,875,880,886,892,897,903,908,914,919,925,930,936,941,947,952,958,963,969,974,979,985,990,995,1001,1006,1012,1017,1022,1028,1033,1038,1043,1049,1054,1059,1064,1070,1075,1080,1085,1091,1096,1101,1106,1111,1116,1121,1127,1132,1137,1142,1147,1152,1157,1162,1167,1172,1177,1182,1187,1192,1197,1202,1207,1212,1217,1222,1227,1232,1237,1242,1247,1251,1256,1261,1266,1271,1276,1280,1285,1290,1295,1300,1304,1309,1314,1319,1323,1328,1333,1337,1342,1347,1351,1356,1361,1365,1370,1375,1379,1384,1388,1393,1398,1402,1407,1411,1416,1420,1425,1429,1434,1438,1443,1447,1451,1456,1460,1465,1469,1474,1478,1482,1487,1491,1495,1500,1504,1508,1513,1517,1521,1525,1530,1534,1538,1542,1547,1551,1555,1559,1563,1568,1572,1576,1580,1584,1588,1592,1596,1601,1605,1609,1613,1617,1621,1625,1629,1633,1637,1641,1645,1649,1653,1657,1661,1665,1668,1672,1676,1680,1684,1688,1692,1696,1699,1703,1707,1711,1715,1718,1722,1726,1730,1734,1737,1741,1745,1748,1752,1756,1759,1763,1767,1770,1774,1778,1781,1785,1789,1792,1796,1799,1803,1806,1810,1813,1817,1820,1824,1827,1831,1834,1838,1841,1845,1848,1852,1855,1858,1862,1865,1868,1872,1875,1878,1882,1885,1888,1892,1895,1898,1902,1905,1908,1911,1914,1918,1921,1924,1927,1930,1934,1937,1940,1943,1946,1949,1952,1955,1959,1962,1965,1968,1971,1974,1977,1980,1983,1986,1989,1992,1995,1998,2000,2000,2000,2000,2000,2000,2000,2000,2000,2000,2000,2000];
  /** Medelbetyg på skalan 1–5 → jämförelsetal 0–20 (bilaga 4). */
  const sifferToJt = avg => SIFFER_TABLE[Math.round((Math.min(5, Math.max(1, Number(avg) || 1)) - 1) * 100)] / 100;
  /** Närmaste betyg i ett annat system (jämförs på siffervärdet; vid lika väljs det lägre). Ungefärlig omvandling. */
  function convertGrade(g, toSys) {
    const v = GRADE_VALUE[g]; const list = (GRADE_SYSTEMS[toSys] || {}).grades;
    if (v === undefined || !list) return null;
    if (list.includes(String(g))) return String(g);
    return list.reduce((best, x) => { const d = Math.abs(GRADE_VALUE[x] - v), bd = Math.abs(GRADE_VALUE[best] - v); return d < bd - 1e-9 || (Math.abs(d - bd) < 1e-9 && GRADE_VALUE[x] < GRADE_VALUE[best]) ? x : best; });
  }

  // ---- Kurskatalog (Gy11) ------------------------------------------------
  // p = gymnasiepoäng. math = matematiknivå (för meritpoäng/underliggande kurser).
  // ml = steg i moderna språk.
  const COURSES = [
    ['Sv1', 'Svenska 1', 100], ['Sv2', 'Svenska 2', 100], ['Sv3', 'Svenska 3', 100],
    ['Sva1', 'Svenska som andraspråk 1', 100], ['Sva2', 'Svenska som andraspråk 2', 100], ['Sva3', 'Svenska som andraspråk 3', 100],
    ['En5', 'Engelska 5', 100], ['En6', 'Engelska 6', 100], ['En7', 'Engelska 7', 100],
    ['Ma1a', 'Matematik 1a', 100, { math: 1 }], ['Ma1b', 'Matematik 1b', 100, { math: 1 }], ['Ma1c', 'Matematik 1c', 100, { math: 1 }],
    ['Ma2a', 'Matematik 2a', 100, { math: 2 }], ['Ma2b', 'Matematik 2b', 100, { math: 2 }], ['Ma2c', 'Matematik 2c', 100, { math: 2 }],
    ['Ma3b', 'Matematik 3b', 100, { math: 3 }], ['Ma3c', 'Matematik 3c', 100, { math: 3 }],
    ['Ma4', 'Matematik 4', 100, { math: 4 }], ['Ma5', 'Matematik 5', 100, { math: 5 }],
    ['MaSpec', 'Matematik specialisering', 100, { math: 6 }],
    ['MaSpec2', 'Matematik specialisering (kurs 2)', 100, { math: 6 }],
    ['Bi1', 'Biologi 1', 100], ['Bi2', 'Biologi 2', 100],
    ['Fy1a', 'Fysik 1a', 150], ['Fy1b1', 'Fysik 1b1', 50], ['Fy1b2', 'Fysik 1b2', 100], ['Fy2', 'Fysik 2', 100],
    ['Ke1', 'Kemi 1', 100], ['Ke2', 'Kemi 2', 100],
    ['Nk1a1', 'Naturkunskap 1a1', 50], ['Nk1a2', 'Naturkunskap 1a2', 50], ['Nk1b', 'Naturkunskap 1b', 100], ['Nk2', 'Naturkunskap 2', 100],
    ['Sh1a1', 'Samhällskunskap 1a1', 50], ['Sh1a2', 'Samhällskunskap 1a2', 50], ['Sh1b', 'Samhällskunskap 1b', 100],
    ['Sh2', 'Samhällskunskap 2', 100], ['Sh3', 'Samhällskunskap 3', 100],
    ['Hi1a1', 'Historia 1a1', 50], ['Hi1a2', 'Historia 1a2', 50], ['Hi1b', 'Historia 1b', 100], ['Hi2a', 'Historia 2a', 100],
    ['Hi2b', 'Historia 2b – kultur', 100], ['Hi3', 'Historia 3', 100],
    ['Re1', 'Religionskunskap 1', 50], ['Re2', 'Religionskunskap 2', 50], ['Idh1', 'Idrott och hälsa 1', 100], ['Idh2', 'Idrott och hälsa 2', 100],
    ['Fi1', 'Filosofi 1', 50], ['Fi2', 'Filosofi 2', 50], ['Ps1', 'Psykologi 1', 50], ['Ps2a', 'Psykologi 2a', 50], ['Ge1', 'Geografi 1', 100],
    ['Sov', 'Sociologi', 100], ['Led', 'Ledarskap och organisation', 100], ['Int', 'Internationella relationer', 100],
    ['Fek1', 'Företagsekonomi 1', 100], ['Fek2', 'Företagsekonomi 2', 100], ['Entr', 'Entreprenörskap och företagande', 100],
    ['Prj', 'Privatjuridik', 100], ['Affj', 'Affärsjuridik', 100], ['Mark', 'Marknadsföring', 100],
    ['Tek1', 'Teknik 1', 150], ['Prog1', 'Programmering 1', 100], ['Prog2', 'Programmering 2', 100], ['Webb1', 'Webbutveckling 1', 100],
    ['Dnt', 'Dator- och nätverksteknik', 100], ['Cad1', 'CAD 1', 50], ['Kons1', 'Konstruktion 1', 100],
    ['Biot', 'Bioteknik', 100], ['Mil', 'Miljö- och energikunskap', 100],
    ['Est', 'Estetisk kommunikation 1', 100], ['Bild', 'Bild', 100], ['Mus', 'Instrument eller sång 1', 100],
    ['ML1', 'Moderna språk 1', 100, { ml: 1 }], ['ML2', 'Moderna språk 2', 100, { ml: 2 }], ['ML3', 'Moderna språk 3', 100, { ml: 3 }],
    ['ML4', 'Moderna språk 4', 100, { ml: 4 }], ['ML5', 'Moderna språk 5', 100, { ml: 5 }],
    ['ML6', 'Moderna språk 6', 100, { ml: 6 }], ['ML7', 'Moderna språk 7', 100, { ml: 7 }],
    ['GA', 'Gymnasiearbete', 100, { ga: true }],
    ['Ovr', 'Övrig kurs (skriv namn)', 100, { custom: true }],
  ].map(([id, name, p, extra]) => Object.assign({ id, name, p }, extra || {}));
  const COURSE = Object.fromEntries(COURSES.map(c => [c.id, c]));

  // ---- Behörighetskrav (tokens) -----------------------------------------
  // Varje krav har ett antal alternativ; ett alternativ är uppfyllt om alla
  // dess kurser har lägst E. mathLvl används för regeln att kurser som krävs
  // (och underliggande kurser) inte ger meritpoäng.
  const REQ = {
    Sv3: { label: 'Svenska 3 (eller Svenska som andraspråk 3)', alts: [['Sv3'], ['Sva3']] },
    En6: { label: 'Engelska 6', alts: [['En6']] },
    En7: { label: 'Engelska 7', alts: [['En7']] },
    Ma2: { label: 'Matematik 2a/2b/2c', alts: [['Ma2a'], ['Ma2b'], ['Ma2c']], mathLvl: 2 },
    Ma3b: { label: 'Matematik 3b/3c', alts: [['Ma3b'], ['Ma3c']], mathLvl: 3 },
    Ma3c: { label: 'Matematik 3c', alts: [['Ma3c']], mathLvl: 3 },
    Ma4: { label: 'Matematik 4', alts: [['Ma4']], mathLvl: 4 },
    Ma5: { label: 'Matematik 5', alts: [['Ma5']], mathLvl: 5 },
    Bi1: { label: 'Biologi 1', alts: [['Bi1']] },
    Bi2: { label: 'Biologi 2', alts: [['Bi2']] },
    Fy1: { label: 'Fysik 1a (eller 1b1 + 1b2)', alts: [['Fy1a'], ['Fy1b1', 'Fy1b2']] },
    Fy2: { label: 'Fysik 2', alts: [['Fy2']] },
    Ke1: { label: 'Kemi 1', alts: [['Ke1']] },
    Ke2: { label: 'Kemi 2', alts: [['Ke2']] },
    Nk1b: { label: 'Naturkunskap 1b (eller 1a1 + 1a2, eller Bi1 + Fy1 + Ke1)', alts: [['Nk1b'], ['Nk1a1', 'Nk1a2'], ['Bi1', 'Fy1a', 'Ke1'], ['Bi1', 'Fy1b1', 'Fy1b2', 'Ke1']] },
    Sh1b: { label: 'Samhällskunskap 1b (eller 1a1 + 1a2)', alts: [['Sh1b'], ['Sh1a1', 'Sh1a2']] },
    Hi1b: { label: 'Historia 1b (eller 1a1 + 1a2)', alts: [['Hi1b'], ['Hi1a1', 'Hi1a2']] },
    Nk2: { label: 'Naturkunskap 2', alts: [['Nk2']] },
    ML3: { label: 'Moderna språk 3', alts: [['ML3']], mlStep: 3 },
    Idh1: { label: 'Idrott och hälsa 1', alts: [['Idh1']] },
  };

  // Grundläggande behörighet för yrkesexamen (faktabladet): E i Sv2+Sv3
  // (alt. Sva2+Sva3) och Engelska 6.
  const YRKES_GRUND = [
    { label: 'Svenska 2 och 3 (eller Svenska som andraspråk 2 och 3)', alts: [['Sv2', 'Sv3'], ['Sva2', 'Sva3']] },
    { label: 'Engelska 6', alts: [['En6']] },
  ];
  const GRUND_KOMPL_IDS = ['Sv2', 'Sv3', 'Sva2', 'Sva3', 'En6'];

  // ---- Hjälpfunktioner ---------------------------------------------------
  const round2 = x => Math.round((x + 1e-9) * 100) / 100;

  /** Bästa godkända rad för en kurs-id i en uppsättning rader. */
  function passedRow(rows, id) {
    return rows.find(r => r.id === id && PASSED(r.grade)) || null;
  }

  /** Försök uppfylla ett krav. Returnerar {ok, alt, missingBest}. */
  function checkReq(rows, req) {
    for (const alt of req.alts) {
      if (alt.every(id => passedRow(rows, id))) return { ok: true, alt };
    }
    // Välj det alternativ som kräver minst antal poäng att läsa in.
    let best = null;
    for (const alt of req.alts) {
      const missing = alt.filter(id => !passedRow(rows, id));
      const pts = missing.reduce((s, id) => s + COURSE[id].p, 0);
      if (!best || pts < best.pts) best = { alt, missing, pts };
    }
    return { ok: false, alt: best.alt, missing: best.missing, missingPoints: best.pts };
  }

  /**
   * Gör en "vy" av raderna för urvalsgrupp BI eller BII.
   * BI = gymnasiebetyg utan komplettering: höjda betyg räknas med sitt
   * ursprungliga värde, nya kompletteringskurser räknas inte – utom kurser
   * kompletterade för grundläggande behörighet efter yrkesexamen (de ingår i BI).
   */
  function rowsFor(rows, group, examType) {
    if (group === 'BII') return rows.slice();
    const out = [];
    for (const r of rows) {
      if (!r.kompl) { out.push(r); continue; }
      if (r.origGrade) { out.push(Object.assign({}, r, { grade: r.origGrade })); continue; }
      if (examType === 'yrkes' && GRUND_KOMPL_IDS.includes(r.id)) out.push(r);
    }
    return out;
  }

  function checkGrund(rows, examType) {
    if (examType === 'hf') return { ok: true, missing: [] };
    if (examType === 'none') return { ok: false, noExam: true, missing: [] };
    const missing = [];
    for (const req of YRKES_GRUND) {
      const res = checkReq(rows, req);
      if (!res.ok) missing.push({ label: req.label, courses: res.missing, points: res.missingPoints });
    }
    return { ok: missing.length === 0, missing };
  }

  // ---- Meritpoäng --------------------------------------------------------
  /**
   * Räknar meritpoäng ur en lista rader (redan filtrerade till sådana som
   * får räknas). excl = {mathLvl, mlStep, ids:Set} för kurser som krävs.
   * Returnerar {total, math, eng, ml, items:[{text, pts}]}.
   */
  function meritPoints(rows, excl) {
    const items = [];
    const ok = r => PASSED(r.grade) && !isSiffer(r.grade) && !excl.ids.has(r.id); // sifferbetyg ger inga meritpoäng

    // Matematik: Ma2, Ma3, Ma4 0,5 vardera; Ma5 1,0; varje specialisering 0,5. Max 1,5.
    let math = 0;
    const mathLevels = [2, 3, 4, 5];
    for (const lvl of mathLevels) {
      if (lvl <= excl.mathLvl) continue; // krävs eller underliggande
      const r = rows.find(x => ok(x) && COURSE[x.id] && COURSE[x.id].math === lvl);
      if (r) {
        const pts = lvl === 5 ? 1.0 : 0.5;
        math += pts; items.push({ area: 'Matematik', text: COURSE[r.id].name, pts });
      }
    }
    rows.filter(x => ok(x) && COURSE[x.id] && COURSE[x.id].math === 6).forEach(r => {
      math += 0.5; items.push({ area: 'Matematik', text: r.name || 'Matematik specialisering', pts: 0.5 });
    });
    const mathCapped = Math.min(1.5, math);

    // Engelska: Engelska 7 = 1,0.
    const eng = rows.some(x => ok(x) && x.id === 'En7') ? 1.0 : 0;
    if (eng) items.push({ area: 'Engelska', text: 'Engelska 7', pts: 1.0 });

    // Moderna språk: steg 3 = 0,5, steg 4 = 1,0, steg 5 = 0,5 (samma språk).
    // Har man steg 4 men inte steg 5 ger ett annat språk (lägst steg 2) 0,5. Max 1,5.
    const langs = {};
    rows.filter(x => ok(x) && COURSE[x.id] && COURSE[x.id].ml).forEach(r => {
      const key = (r.lang || '').trim().toLowerCase() || '(språk ej angivet)';
      (langs[key] = langs[key] || new Set()).add(COURSE[r.id].ml);
    });
    let mlBest = 0, mlItems = [];
    const keys = Object.keys(langs);
    for (const L of keys) {
      const s = langs[L]; let pts = 0; const it = [];
      const disp = L.charAt(0).toUpperCase() + L.slice(1);
      if (s.has(3) && excl.mlStep < 3) { pts += 0.5; it.push({ area: 'Moderna språk', text: disp + ' steg 3', pts: 0.5 }); }
      if (s.has(4)) { pts += 1.0; it.push({ area: 'Moderna språk', text: disp + ' steg 4', pts: 1.0 }); }
      if (s.has(5)) { pts += 0.5; it.push({ area: 'Moderna språk', text: disp + ' steg 5', pts: 0.5 }); }
      if (s.has(4) && !s.has(5)) {
        const other = keys.find(M => M !== L && Math.max(...langs[M]) >= 2);
        if (other) {
          pts += 0.5;
          it.push({ area: 'Moderna språk', text: other.charAt(0).toUpperCase() + other.slice(1) + ' (annat språk, steg ' + Math.max(...langs[other]) + ')', pts: 0.5 });
        }
      }
      if (pts > mlBest) { mlBest = pts; mlItems = it; }
    }
    items.push(...mlItems);
    const ml = Math.min(1.5, mlBest);

    const raw = mathCapped + eng + ml;
    return { total: Math.min(2.5, raw), raw, math: mathCapped, mathRaw: math, eng, ml, mlRaw: mlBest, items };
  }

  /** Ger raden meritpoäng i princip (oavsett tak)? */
  function isMeritCandidate(r, excl) {
    if (!PASSED(r.grade) || isSiffer(r.grade) || excl.ids.has(r.id)) return false;
    const c = COURSE[r.id];
    if (!c) return false;
    if (r.id === 'En7') return true;
    if (c.math && c.math >= 2 && (c.math > excl.mathLvl || c.math === 6)) return true;
    if (c.ml && c.ml >= 2) return true;
    return false;
  }

  // ---- Jämförelsetal -----------------------------------------------------
  function comparisonNumber(rows) {
    let sum = 0, pts = 0, sS = 0, sP = 0;
    for (const r of rows) {
      const p = Number(r.p) || 0;
      if (isSiffer(r.grade)) { sS += Number(r.grade) * p; sP += p; }
      else { sum += (GRADE_VALUE[r.grade] || 0) * p; pts += p; }
    }
    // Sifferbetyg (1–5): medelbetyget förs över till 0–20 med bilaga 4 och vägs sedan ihop med övriga betyg.
    let siffer = null;
    if (sP) { const avg = round2(sS / sP); siffer = { avg, jt: sifferToJt(avg), points: sP }; sum += siffer.jt * sP; pts += sP; }
    return { value: pts ? sum / pts : 0, sum, points: pts, siffer };
  }

  /**
   * Meritvärde för ett program (krav = lista med tokens) och en urvalsgrupp.
   * Följer faktabladet:
   *  - alla kurser i examen räknas (inte gymnasiearbetet),
   *  - utökade kurser räknas bara om de krävs för behörighet eller ger meritpoäng,
   *  - flera meritkurser: den kombination som ger bäst meritvärde väljs.
   */
  function evaluate(allRows, krav, opts) {
    const examType = opts.examType || 'hf';
    const group = opts.group || 'BII';
    const rows = rowsFor(allRows, group, examType).filter(r => !(COURSE[r.id] && COURSE[r.id].ga));

    // Behörighet
    const grund = checkGrund(rows, examType);
    const reqResults = (krav || []).filter(t => REQ[t]).map(t => ({ token: t, req: REQ[t], res: checkReq(rows, REQ[t]) }));
    const missing = reqResults.filter(x => !x.res.ok);
    const eligible = grund.ok && missing.length === 0;

    // Kurser som krävs → ger inte meritpoäng (inkl. underliggande matte/språk)
    const excl = { mathLvl: 0, mlStep: 0, ids: new Set() };
    const requiredIds = new Set();
    for (const x of reqResults) {
      if (x.req.mathLvl) excl.mathLvl = Math.max(excl.mathLvl, x.req.mathLvl);
      if (x.req.mlStep) excl.mlStep = Math.max(excl.mlStep, x.req.mlStep);
      if (x.res.ok) x.res.alt.forEach(id => requiredIds.add(id));
      if (x.token === 'En7') excl.ids.add('En7');
    }
    if (examType === 'yrkes') GRUND_KOMPL_IDS.forEach(id => requiredIds.add(id));

    // Basrader: examenskurser + utökade kurser som krävs
    const base = rows.filter(r => !r.utokad || requiredIds.has(r.id));
    const optional = rows.filter(r => r.utokad && !requiredIds.has(r.id) && isMeritCandidate(r, excl));

    // Prova alla kombinationer av utökade meritkurser (max 2^12)
    let best = null;
    const n = Math.min(optional.length, 12);
    for (let mask = 0; mask < (1 << n); mask++) {
      const chosen = optional.filter((_, i) => i < n && (mask & (1 << i)));
      const incl = base.concat(chosen);
      const jt = comparisonNumber(incl);
      const jtR = round2(jt.value);
      const mp = meritPoints(incl, excl);
      // En utökad kurs får bara räknas om den faktiskt ger meritpoäng här
      // (annars skulle ett högt betyg i en "onödig" kurs kunna lyfta jämförelsetalet).
      const allGive = chosen.every(c => meritPoints(incl.filter(r => r !== c), excl).raw < mp.raw - 1e-9);
      if (!allGive) continue;
      const mv = round2(jtR + mp.total);
      if (!best || mv > best.meritvarde + 1e-9) {
        best = { jamforelsetal: jtR, jt, merit: mp, meritvarde: mv, included: incl, chosenExtra: chosen };
      }
    }
    return Object.assign(best, { eligible, grund, reqResults, missing, excl, group });
  }

  // ---- Jämförelse mot antagningspoäng -----------------------------------
  /** Tolkar ett antagningspoängvärde: tal, '*' (alla behöriga antogs) eller tomt. */
  function parseCutoff(v) {
    if (v === null || v === undefined) return null;
    const s = String(v).trim();
    if (!s || s === '-' || s === '–') return null;
    if (s === '*' || /^(aa|alla)/i.test(s)) return { all: true };
    const num = parseFloat(s.replace(',', '.'));
    return isNaN(num) ? null : { value: num };
  }

  /**
   * Klassificerar ett program: 'in' | 'near' | 'out' | 'inelig'.
   * mine = {BI: meritvärde|null, BII: meritvärde|null, HP: hp|null}
   */
  function classify(program, mine, near) {
    near = near || { betyg: 1.0, hp: 0.1 };
    const comps = [];
    const add = (group, my, cut, fallback) => {
      if (my === null || my === undefined) return;
      const c = parseCutoff(cut);
      if (!c) return;
      if (c.all) comps.push({ group, my, cutoff: '*', margin: Infinity, fallback });
      else comps.push({ group, my, cutoff: c.value, margin: round2(my - c.value), fallback, scale: group === 'HP' ? near.hp : near.betyg });
    };
    add('BI', mine.BI, program.BI);
    if (mine.BII !== null && mine.BII !== undefined) {
      if (parseCutoff(program.BII)) add('BII', mine.BII, program.BII);
      else add('BII', mine.BII, program.BI, true); // ingen BII-gräns: jämför med BI som riktvärde
    }
    add('HP', mine.HP, program.HP);
    if (!comps.length) return { status: 'nodata', comps };
    const ok = comps.filter(c => c.margin >= 0);
    if (ok.length) return { status: 'in', comps, best: ok.sort((a, b) => b.margin - a.margin)[0] };
    // närmast: relativt avstånd
    const rel = comps.map(c => Object.assign({ rel: -c.margin / c.scale }, c)).sort((a, b) => a.rel - b.rel);
    return { status: rel[0].rel <= 1 ? 'near' : 'out', comps, best: rel[0] };
  }

  global.Merit = {
    GRADE_VALUE, GRADE_SYSTEMS, SIFFER_TABLE, COURSES, COURSE, REQ, YRKES_GRUND, PASSED, FAILED, isSiffer, systemOf, sifferToJt, convertGrade,
    round2, checkReq, rowsFor, checkGrund, meritPoints, comparisonNumber,
    evaluate, parseCutoff, classify,
  };
})(typeof window !== 'undefined' ? window : globalThis);

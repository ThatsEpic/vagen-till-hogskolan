/* =====================================================================
   data.js – exempeldata
   ANTAGNINGSPOÄNG: hämtade 2026-12-03 från UHR:s söktjänst för
   antagningsstatistik (https://www.uhr.se/studier-och-antagning/antagningsstatistik/),
   antagningsomgång HÖSTTERMINEN 2025, URVAL 2, urvalsgrupperna BI och HP
   (standardvisningen). '*' = alla behöriga sökande antogs (0 reserver).
   BII visas inte i standardvisningen och lämnas därför tomt – importera
   egen statistik för BII.
   BEHÖRIGHETSKRAV (krav): typiska särskilda behörighetskrav för respektive
   programtyp, inlagda för hand. De kan skilja mellan lärosäten och år –
   kontrollera alltid på antagning.se innan du söker.
   ===================================================================== */
(function (global) {
  'use strict';
  const T = 'HT 2025';
  const L = { lak: ['Bi2', 'Fy2', 'Ke2', 'Ma4'], civ: ['Fy2', 'Ke1', 'Ma4'], hing: ['Fy1', 'Ke1', 'Ma3c'],
    psy: ['Ma2', 'Sh1b'], jur: ['Hi1b', 'Sh1b'], ssk: ['Ma2', 'Nk1b', 'Sh1b'], soc: ['Sh1b'], eko: ['Ma3b', 'Sh1b'],
    gl: ['Ma2', 'Nk1b', 'Sh1b'], fsk: ['Nk1b', 'Sh1b'], fys: ['Bi1', 'Fy1', 'Ke1', 'Ma2'], apo: ['Bi2', 'Fy1', 'Ke2', 'Ma4'],
    sys: ['Ma2'], log: ['Ma2', 'Nk1b', 'Sh1b'], ark: ['Fy1', 'Ma3b'], bas: [] };

  // [kod, namn, lärosäte, ort, BI, HP, kravnyckel, kategori, not]
  const raw = [
    ['KI-41006', 'Läkarprogrammet', 'Karolinska institutet', 'Solna', '22.19', '1.70', 'lak', 'Vård & medicin'],
    ['LU-80510', 'Läkarprogrammet', 'Lunds universitet', 'Lund', '22.29', '1.75', 'lak', 'Vård & medicin'],
    ['GU-01000', 'Läkarprogrammet', 'Göteborgs universitet', 'Göteborg', '21.70', '1.65', 'lak', 'Vård & medicin'],
    ['LIU-50313', 'Läkarprogrammet', 'Linköpings universitet', 'Linköping', '21.51', '1.60', 'lak', 'Vård & medicin'],
    ['ORU-89500', 'Läkarprogrammet', 'Örebro universitet', 'Örebro', '21.46', '1.60', 'lak', 'Vård & medicin'],
    ['UMU-P1308', 'Läkarprogrammet', 'Umeå universitet', 'Umeå', '21.30', '1.55', 'lak', 'Vård & medicin'],
    ['KI-41013', 'Tandläkarprogrammet', 'Karolinska institutet', 'Huddinge', '21.04', '1.40', 'lak', 'Vård & medicin'],
    ['GU-07000', 'Tandläkarprogrammet', 'Göteborgs universitet', 'Göteborg', '20.85', '1.40', 'lak', 'Vård & medicin'],
    ['MAU-57802', 'Tandläkarutbildning', 'Malmö universitet', 'Malmö', '20.57', '1.35', 'lak', 'Vård & medicin'],
    ['SLU-91065', 'Veterinärprogrammet', 'Sveriges lantbruksuniversitet', 'Uppsala', '20.26', '1.50', 'lak', 'Vård & medicin'],
    ['UMU-P1576', 'Apotekarprogrammet', 'Umeå universitet', 'Umeå', '19.80', '1.10', 'apo', 'Vård & medicin'],
    ['GU-04000', 'Apotekarprogrammet', 'Göteborgs universitet', 'Göteborg', '18.59', '1.10', 'apo', 'Vård & medicin'],
    ['UU-P3100', 'Apotekarprogrammet', 'Uppsala universitet', 'Uppsala', '18.28', '1.05', 'apo', 'Vård & medicin'],
    ['LU-80525', 'Fysioterapeutprogrammet', 'Lunds universitet', 'Lund', '19.32', '1.20', 'fys', 'Vård & medicin'],
    ['GU-04002', 'Fysioterapeutprogrammet', 'Göteborgs universitet', 'Göteborg', '19.31', '1.15', 'fys', 'Vård & medicin'],
    ['LIU-50325', 'Fysioterapeutprogrammet', 'Linköpings universitet', 'Linköping', '18.53', '0.95', 'fys', 'Vård & medicin'],
    ['KI-41004', 'Fysioterapeutprogrammet', 'Karolinska institutet', 'Huddinge', '17.54', '0.80', 'fys', 'Vård & medicin'],
    ['LTU-83133', 'Fysioterapeut', 'Luleå tekniska universitet', 'Luleå', '13.58', '0.35', 'fys', 'Vård & medicin'],
    ['BTH-87130', 'Sjuksköterskeprogrammet', 'Blekinge tekniska högskola', 'Karlskrona', '14.50', '0.40', 'ssk', 'Vård & medicin'],
    ['KI-41005', 'Logopedprogrammet', 'Karolinska institutet', 'Huddinge', '15.13', '0.55', 'log', 'Vård & medicin'],
    ['GU-04030', 'Logopedprogrammet', 'Göteborgs universitet', 'Göteborg', '14.84', '0.60', 'log', 'Vård & medicin'],
    ['LU-80530', 'Logopedprogrammet', 'Lunds universitet', 'Lund', '13.10', '0.30', 'log', 'Vård & medicin'],
    ['LIU-50342', 'Logopedprogrammet', 'Linköpings universitet', 'Linköping', '*', '*', 'log', 'Vård & medicin'],

    ['LU-80438', 'Psykologprogrammet', 'Lunds universitet', 'Lund', '21.88', '1.65', 'psy', 'Samhälle & beteende'],
    ['GU-74001', 'Psykologprogrammet', 'Göteborgs universitet', 'Göteborg', '21.48', '1.65', 'psy', 'Samhälle & beteende'],
    ['LNU-G0466', 'Psykologprogrammet', 'Linnéuniversitetet', 'Växjö', '21.30', '1.45', 'psy', 'Samhälle & beteende'],
    ['SU-36082', 'Psykologprogrammet', 'Stockholms universitet', 'Stockholm', '21.25', '1.60', 'psy', 'Samhälle & beteende'],
    ['ORU-39504', 'Psykologprogrammet', 'Örebro universitet', 'Örebro', '21.03', '1.45', 'psy', 'Samhälle & beteende'],
    ['LIU-50000', 'Psykologprogrammet', 'Linköpings universitet', 'Linköping', '20.99', '1.55', 'psy', 'Samhälle & beteende'],
    ['KI-41008', 'Psykologprogrammet', 'Karolinska institutet', 'Solna', '20.94', '1.50', 'psy', 'Samhälle & beteende'],
    ['KAU-80467', 'Psykologprogrammet', 'Karlstads universitet', 'Karlstad', '20.94', '1.45', 'psy', 'Samhälle & beteende'],
    ['LTU-83149', 'Psykologprogrammet', 'Luleå tekniska universitet', 'Luleå', '20.47', '1.25', 'psy', 'Samhälle & beteende'],
    ['MIU-P4361', 'Psykologprogrammet', 'Mittuniversitetet', 'Östersund', '20.21', '1.30', 'psy', 'Samhälle & beteende'],
    ['LU-80300', 'Juristprogrammet', 'Lunds universitet', 'Lund', '21.77', '1.55', 'jur', 'Samhälle & beteende'],
    ['GU-85000', 'Juristprogrammet', 'Göteborgs universitet', 'Göteborg', '20.83', '1.40', 'jur', 'Samhälle & beteende'],
    ['SU-29143', 'Juristprogrammet', 'Stockholms universitet', 'Stockholm', '20.57', '1.35', 'jur', 'Samhälle & beteende'],
    ['ORU-39501', 'Juristprogrammet', 'Örebro universitet', 'Örebro', '20.26', '1.20', 'jur', 'Samhälle & beteende'],
    ['KAU-80485', 'Juristprogrammet', 'Karlstads universitet', 'Karlstad', '19.95', '1.20', 'jur', 'Samhälle & beteende'],
    ['GU-79002', 'Socionomprogrammet', 'Göteborgs universitet', 'Göteborg', '18.75', '1.00', 'soc', 'Samhälle & beteende'],
    ['HIG-19326', 'Socionomprogrammet', 'Högskolan i Gävle', 'Norrtälje', '17.90', '0.75', 'soc', 'Samhälle & beteende'],
    ['HH-12818', 'Socionomprogrammet', 'Högskolan i Halmstad', 'Halmstad', '17.21', '0.75', 'soc', 'Samhälle & beteende'],
    ['HDA-H3LL2', 'Socionomprogrammet', 'Högskolan Dalarna', 'Falun', '14.83', '0.40', 'soc', 'Samhälle & beteende'],

    ['GU-81002', 'Ekonomie kandidatprogram', 'Göteborgs universitet', 'Göteborg', '19.89', '1.35', 'eko', 'Ekonomi'],
    ['GU-80026', 'Handelshögskolans logistikprogram', 'Göteborgs universitet', 'Göteborg', '19.05', '1.20', 'eko', 'Ekonomi'],
    ['HH-10002', 'Civilekonomprogrammet', 'Högskolan i Halmstad', 'Halmstad', '18.74', '1.15', 'eko', 'Ekonomi'],
    ['HJ-52569', 'Civilekonomprogrammet – Företagsekonomi', 'Jönköping University', 'Jönköping', '18.40', '', 'eko', 'Ekonomi'],
    ['HB-52128', 'Civilekonomprogrammet', 'Högskolan i Borås', 'Borås', '17.54', '0.90', 'eko', 'Ekonomi'],

    ['LU-80100', 'Civilingenjörsutbildning i teknisk fysik', 'Lunds universitet', 'Lund', '22.08', '1.80', 'civ', 'Teknik & data'],
    ['LU-80140', 'Civilingenjörsutbildning i industriell ekonomi', 'Lunds universitet', 'Lund', '21.93', '1.75', 'civ', 'Teknik & data'],
    ['KTH-32106', 'Civilingenjörsutbildning i industriell ekonomi', 'Kungl. Tekniska högskolan', 'Stockholm', '21.67', '1.70', 'civ', 'Teknik & data'],
    ['KTH-32102', 'Civilingenjörsutbildning i datateknik', 'Kungl. Tekniska högskolan', 'Stockholm', '20.63', '1.50', 'civ', 'Teknik & data'],
    ['LU-80104', 'Civilingenjörsutbildning i datateknik', 'Lunds universitet', 'Lund', '19.63', '1.45', 'civ', 'Teknik & data'],
    ['CTH-49000', 'Datateknik (civilingenjörsprogram)', 'Chalmers tekniska högskola', 'Göteborg', '18.49', '1.35', 'civ', 'Teknik & data'],
    ['BTH-87118', 'Civilingenjör i industriell ekonomi och management', 'Blekinge tekniska högskola', 'Karlskrona', '*', '0.75', 'civ', 'Teknik & data'],
    ['MDU-44804', 'Civilingenjörsprogrammet i Tillförlitliga system', 'Mälardalens universitet', 'Västerås', '*', '*', 'civ', 'Teknik & data'],
    ['CTH-62000', 'Datateknik (högskoleingenjörsprogram)', 'Chalmers tekniska högskola', 'Göteborg', '17.29', '1.30', 'hing', 'Teknik & data'],
    ['HV-93600', 'Datateknik, högskoleingenjör', 'Högskolan Väst', 'Trollhättan', '13.58', '0.60', 'hing', 'Teknik & data'],
    ['HH-13014', 'Dataingenjör', 'Högskolan i Halmstad', 'Halmstad', '*', '*', 'hing', 'Teknik & data'],
    ['ORU-29503', 'Systemvetenskapliga programmet', 'Örebro universitet', 'Örebro', '17.71', '1.00', 'sys', 'Teknik & data'],
    ['UMU-P1222', 'Systemvetenskapliga programmet, design, interaktion och innovation', 'Umeå universitet', 'Umeå', '16.37', '0.95', 'sys', 'Teknik & data'],
    ['HDA-H3LW7', 'Systemvetenskapliga programmet', 'Högskolan Dalarna', 'Borlänge', '13.45', '0.35', 'sys', 'Teknik & data'],
    ['LU-80040', 'Arkitektutbildning', 'Lunds universitet', 'Lund', '20.77', '1.50', 'ark', 'Teknik & data'],
    ['UMU-P1592', 'Arkitektprogrammet', 'Umeå universitet', 'Umeå', '18.80', '1.05', 'ark', 'Teknik & data'],

    ['GU-92038', 'Grundlärarprogrammet, förskoleklass och åk 1–3', 'Göteborgs universitet', 'Göteborg', '*', '*', 'gl', 'Lärare'],
    ['HJ-52232', 'Grundlärarprogrammet, förskoleklass och åk 1–3', 'Jönköping University', 'Jönköping', '*', '', 'gl', 'Lärare'],
    ['GU-93003', 'Förskollärarprogrammet', 'Göteborgs universitet', 'Göteborg', '*', '*', 'fsk', 'Lärare'],

    ['HH-13025', 'Tekniskt basår', 'Högskolan i Halmstad', 'Halmstad', '11.11', '0.45', 'bas', 'Basår'],
    ['HB-52199', 'Tekniskt basår', 'Högskolan i Borås', 'Borås', '*', '*', 'bas', 'Basår'],
    ['BTH-87134', 'Tekniskt basår', 'Blekinge tekniska högskola', 'Karlskrona', '*', '*', 'bas', 'Basår'],
    ['CTH-95000', 'Tekniskt basår', 'Chalmers tekniska högskola', 'Göteborg', '', '1.20', 'bas', 'Basår'],
  ];

  const notes = {
    ark: 'Vissa arkitektutbildningar har även arbetsprov/alternativt urval.',
    bas: 'Basåret ger behörighet (inte meritvärde) och leder ofta till en garanterad plats på ett ingenjörs- eller naturvetenskapligt program.',
    lak: 'Läkar-, tandläkar- och veterinärutbildningar kan ha något olika krav på Fysik – kontrollera.',
  };

  const PROGRAMS = raw.map(([kod, namn, larosate, ort, BI, HP, k, kategori]) => ({
    kod, namn, larosate, ort, termin: T, urval: 'Urval 2', BI, BII: '', HP,
    krav: L[k].slice(), kategori, not: notes[k] || '', kalla: 'UHR antagningsstatistik ' + T + ', urval 2', exempel: true,
  }));

  // ---- Förifyllda kurspaket (typiska Gy11-upplägg) ----------------------
  // Utgångspunkt – justera efter din egen studieplan.
  const PRESETS = {
    NA: { name: 'Naturvetenskapsprogrammet (inr. naturvetenskap)', exam: 'hf', courses: ['Sv1', 'Sv2', 'Sv3', 'En5', 'En6', 'Ma1c', 'Ma2c', 'Ma3c', 'Ma4', 'Hi1a1', 'Idh1', 'Re1', 'Sh1b', 'Bi1', 'Bi2', 'Fy1a', 'Fy2', 'Ke1', 'Ke2', ['ML3', 'Tyska'], ['ML4', 'Tyska'], 'GA', ['Ovr', 'Programfördjupning', 150], ['Ovr', 'Individuellt val', 200]] },
    TE: { name: 'Teknikprogrammet', exam: 'hf', courses: ['Sv1', 'Sv2', 'Sv3', 'En5', 'En6', 'Ma1c', 'Ma2c', 'Ma3c', 'Ma4', 'Hi1a1', 'Idh1', 'Re1', 'Sh1a1', 'Fy1a', 'Ke1', 'Tek1', 'Prog1', 'GA', ['Ovr', 'Inriktningskurser', 300], ['Ovr', 'Programfördjupning', 250], ['Ovr', 'Individuellt val', 200]] },
    EK: { name: 'Ekonomiprogrammet (inr. ekonomi)', exam: 'hf', courses: ['Sv1', 'Sv2', 'Sv3', 'En5', 'En6', 'Ma1b', 'Ma2b', 'Ma3b', 'Hi1b', 'Idh1', 'Nk1b', 'Re1', 'Sh1b', 'Fek1', 'Fek2', 'Entr', 'Prj', 'Ps1', ['ML3', 'Spanska'], ['ML4', 'Spanska'], 'GA', ['Ovr', 'Programfördjupning', 300], ['Ovr', 'Individuellt val', 200]] },
    SA: { name: 'Samhällsvetenskapsprogrammet (inr. samhällsvetenskap)', exam: 'hf', courses: ['Sv1', 'Sv2', 'Sv3', 'En5', 'En6', 'Ma1b', 'Ma2b', 'Hi1b', 'Idh1', 'Nk1b', 'Re1', 'Sh1b', 'Sh2', 'Sh3', 'Fi1', 'Ps1', 'Ge1', 'Hi2a', ['ML3', 'Franska'], ['ML4', 'Franska'], 'GA', ['Ovr', 'Programfördjupning', 350], ['Ovr', 'Individuellt val', 200]] },
    VO: { name: 'Vård- och omsorgsprogrammet (yrkesexamen)', exam: 'yrkes', courses: ['Sv1', 'En5', 'Ma1a', 'Hi1a1', 'Idh1', 'Nk1a1', 'Re1', 'Sh1a1', 'GA', ['Ovr', 'Programgemensamma yrkeskurser', 1150], ['Ovr', 'Programfördjupning', 450], ['Ovr', 'Individuellt val', 200]] },
    EL: { name: 'El- och energiprogrammet (yrkesexamen)', exam: 'yrkes', courses: ['Sv1', 'En5', 'Ma1a', 'Hi1a1', 'Idh1', 'Nk1a1', 'Re1', 'Sh1a1', 'GA', ['Ovr', 'Programgemensamma yrkeskurser', 400], ['Ovr', 'Inriktning och programfördjupning', 1200], ['Ovr', 'Individuellt val', 200]] },
  };

  // ---- Andra vägar (ingen nationell antagningspoäng) ---------------------
  const OTHER_PATHS = [
    { namn: 'Yrkeshögskolan (YH)', text: 'Yrkesinriktade utbildningar (t.ex. inom IT, ekonomi, vård, bygg) som tas fram tillsammans med arbetslivet. Behörighet: oftast gymnasieexamen eller motsvarande plus ibland särskilda kurser. Urvalet görs av varje utbildningsanordnare (betyg, prov, intervju eller arbetslivserfarenhet) – det finns inga nationella antagningspoäng att jämföra med.', lank: 'https://www.yrkeshogskolan.se/', lanktext: 'yrkeshogskolan.se' },
    { namn: 'Folkhögskola – allmän kurs', text: 'Ger grundläggande (och ofta särskild) behörighet. Du söker sedan högskolan i urvalsgruppen BF, med ett eget meritvärde som bygger på studieomdöme – inte på gymnasiebetygen. Bra alternativ om du saknar många kurser eller vill ha en ny start.', lank: 'https://www.folkhogskola.nu/', lanktext: 'folkhogskola.nu' },
    { namn: 'Komvux i hemkommunen', text: 'Avgiftsfritt. Du har rätt att läsa kurser som ger grundläggande och särskild behörighet till högskolan. Kurser kan ofta läsas på distans och startar flera gånger per år. Ansök via din kommuns vuxenutbildning.', lank: 'https://www.skolverket.se/', lanktext: 'skolverket.se' },
    { namn: 'Högskoleprovet', text: 'Ger en egen urvalsgrupp (HP) men aldrig behörighet. Resultatet gäller i 8 år och provet går normalt två gånger per år (vår och höst). Bra komplement om ditt meritvärde inte räcker.', lank: 'https://www.studera.nu/hogskoleprov/', lanktext: 'studera.nu/hogskoleprov' },
  ];

  global.SeedData = { PROGRAMS, PRESETS, OTHER_PATHS, KALLA_URL: 'https://www.uhr.se/studier-och-antagning/antagningsstatistik/' };
})(typeof window !== 'undefined' ? window : globalThis);

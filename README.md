# Vägen till högskolan

Webbapp för gymnasieelever: räkna ut meritvärde (Gy11), jämför mot antagningspoäng och få en konkret behörighetsplan.

## Starta
Dubbelklicka på `index.html` (fungerar direkt i webbläsaren, ingen installation).
Valfritt: kör `powershell -ExecutionPolicy Bypass -File serve.ps1` och öppna http://localhost:8765/

Obs: Claude-appens förhandsvisning visar `file://`-sidor som en statisk bild där knapparna inte fungerar – använd en vanlig webbläsare eller serve.ps1.

## Inmatning
Färdig lista med Gy11-kurser grupperade per ämne (poäng förifyllda): kryssa i det du läst och välj betyg A–F. Moderna språk matas in per språk (steg 1–7). Sådant som saknas läggs till under "Egna kurser".

## Filer
| Fil | Innehåll |
|---|---|
| `index.html` | Gränssnitt (4 flikar: betyg, chanser, statistik/import, regler) |
| `engine.js` | Beräkningsmotor: jämförelsetal, meritpoäng, behörighet, BI/BII, klassning |
| `data.js` | Exempeldata: 69 program med handinlagda behörighetskrav, kurspaket, andra vägar |
| `data-uhr.js` | Alla program HT 2026, urval 2 (BI, BII, HP) från UHR:s antagningsstatistik, hämtade 2026-12-03 |
| `search.js` | Smart sökning: förkortningar (indek, civing, ssk …), stavfel, gissat område och typiska behörighetskrav |
| `app.js` | UI-logik: mål, träningsplan, behörighetsplan, CSV-/textimport |
| `test.html` | 46 räkneexempel/tester – öppna i webbläsaren, rubriken ska visa "46 godkända, 0 underkända" |

## Regler (källa: UHR/Antagning.se faktablad Gy11, mars 2022)
- A=20, B=17,5, C=15, D=12,5, E=10, F=0, viktat med kurspoäng. Gymnasiearbetet räknas inte.
- Utökade kurser räknas bara om de krävs för behörighet eller ger meritpoäng (bästa kombinationen väljs).
- Meritpoäng max 2,5: moderna språk max 1,5 (steg 3 = 0,5, steg 4 = 1,0, steg 5 = 0,5), Engelska 7 = 1,0, matematik max 1,5 (Ma2/3/4 = 0,5, Ma5 = 1,0, specialisering 0,5). Kurser som krävs (och underliggande) ger inga meritpoäng → meritvärdet räknas per program.
- BI = utan komplettering, BII = med komplettering, HP = högskoleprovet.

## Statistik
`data-uhr.js`: alla program för höstterminen 2026, urval 2, hämtade 2026-12-03 från den JSON-tjänst som UHR:s statistiksida använder (https://www.uhr.se/studier-och-antagning/antagningsstatistik/). Master-/magisterprogram och "senare del av program" är bortfiltrerade i appen.
Exempelprogrammen i `data.js` får HT 2026-siffrorna när programmet finns kvar, annars visas HT 2025.
Behörighetskraven: handinlagda för exempelprogrammen, annars **uppskattade utifrån programtypen** (`search.js`) eller okända – kontrollera på antagning.se.
Nyare statistik kan importeras under fliken Statistik (UHR:s "Spara som CSV-fil" eller kopierad resultatlista).

## Begränsningar
- Gy25 (ämnesbetyg, från HT 2025) räknas med Gy11-reglerna; meritpoängsreglerna för Gy25 håller på att ändras (prop. 2025/26:197).
- Ingen live-hämtning i appen: datan är en ögonblicksbild. Uppdatera genom att hämta om och bygga om `data-uhr.js`, eller importera under Statistik.

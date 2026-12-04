# Slå på inloggning (Supabase) – steg för steg

Appen har stöd för konton:

- **Skapa konto:** e-post → 6-siffrig kod i mejlet → välj lösenord
- **Logga in:** e-post + lösenord, eller **Google**
- **Glömt lösenordet:** ny kod till mejlen → välj nytt lösenord
- Allt användaren fyller i (betyg, mål, plan) sparas i kontot och synkas automatiskt.

Inloggningen körs av [Supabase](https://supabase.com) (gratisnivån räcker). Så länge `config.js` är tom fungerar sidan som förut och sparar bara i webbläsaren.

Räkna med ungefär 20 minuter. Google-delen (steg 5) kan du hoppa över först.

---

## 1. Skapa ett Supabase-projekt
1. Gå till https://supabase.com och skapa ett konto (du kan logga in med GitHub).
2. **New project** → välj ett namn (t.ex. `vagen-till-hogskolan`), ett databaslösenord (spara det någonstans säkert) och regionen **Europe (Stockholm/Frankfurt)**.
3. Vänta tills projektet är klart (1–2 minuter).

## 2. Skapa tabellen
1. Vänstermenyn: **SQL Editor** → **New query**.
2. Klistra in hela innehållet i [`supabase/setup.sql`](supabase/setup.sql) och klicka **Run**.
   Det skapar tabellen `user_data` med Row Level Security (varje användare ser bara sin egen rad).

## 3. Inställningar för e-post och kod
1. **Authentication → Sign In / Providers → Email**:
   - *Enable Email provider*: **på**
   - *Confirm email*: **på**
   - *Email OTP Length*: **6**
   - *Minimum password length*: **8**
   - Spara.
2. **Authentication → Emails → Templates**. Kod-flödet kräver att mejlen innehåller koden (`{{ .Token }}`), inte bara en länk. Ändra både **Confirm signup** och **Magic Link** till t.ex.:

   Ämne: `Din kod till Vägen till högskolan`

   ```html
   <h2>Din kod: {{ .Token }}</h2>
   <p>Skriv in koden i appen för att verifiera din e-post. Koden gäller i en timme.</p>
   <p>Har du inte bett om koden kan du strunta i det här mejlet.</p>
   ```

3. **Authentication → URL Configuration**:
   - *Site URL*: `https://thatsepic.github.io/vagen-till-hogskolan/`
   - *Redirect URLs*: lägg till `https://thatsepic.github.io/vagen-till-hogskolan/` och (för test på datorn) `http://localhost:8766/`

> **Obs – mejlgräns:** Supabase egna mejltjänst skickar bara ett fåtal mejl per timme och är tänkt för test. Ska riktiga användare skapa konton: **Authentication → Emails → SMTP Settings** och koppla in en mejltjänst (t.ex. Resend, Brevo eller SendGrid – alla har gratisnivåer).

## 4. Koppla appen till projektet
1. **Project Settings → API** (eller **Connect**). Kopiera:
   - **Project URL** (t.ex. `https://abcdefghijkl.supabase.co`)
   - **anon public**-nyckeln (den långa, *inte* `service_role`)
2. Fyll i dem i [`config.js`](config.js):

   ```js
   window.APP_CONFIG = {
     supabaseUrl: 'https://abcdefghijkl.supabase.co',
     supabaseAnonKey: 'eyJhbGciOi…',
     googleLogin: true,
   };
   ```
3. Spara och ladda upp till GitHub (eller be Claude göra det). Anon-nyckeln är gjord för att ligga publikt – säkerheten sköts av Row Level Security. Lägg **aldrig** `service_role`-nyckeln i appen.

Nu fungerar e-post + kod + lösenord. Sätt `googleLogin: false` tills steg 5 är klart, så visas inte Google-knappen.

## 5. Google-inloggning
1. Gå till https://console.cloud.google.com → skapa ett projekt.
2. **APIs & Services → OAuth consent screen**: välj *External*, fyll i appnamn och din e-post, spara. Lägg till scopes `email`, `profile`, `openid`.
3. **APIs & Services → Credentials → Create credentials → OAuth client ID**:
   - Typ: **Web application**
   - *Authorized JavaScript origins*: `https://thatsepic.github.io`
   - *Authorized redirect URIs*: `https://<ditt-projekt>.supabase.co/auth/v1/callback`
     (exakt adress finns i Supabase under **Authentication → Sign In / Providers → Google**)
4. Kopiera **Client ID** och **Client secret**.
5. Supabase: **Authentication → Sign In / Providers → Google** → slå på, klistra in Client ID och Client secret, spara.
6. När allt fungerar: publicera OAuth consent screen (*Publish app*) så att alla kan logga in, inte bara testanvändare.

## Så fungerar synken
- Inloggad: varje ändring sparas i webbläsaren direkt och i kontot ca 1 sekund senare (knappen uppe till höger visar ☁️ Sparat).
- Loggar man in på en ny enhet hämtas uppgifterna från kontot.
- Finns det olika uppgifter i kontot och i webbläsaren får användaren välja vilka som ska gälla.
- **Logga ut** tar bort uppgifterna från webbläsaren (bra på delade datorer) – de finns kvar i kontot.
- Användare tas bort under **Authentication → Users**; deras data försvinner automatiskt (`on delete cascade`).

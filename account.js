/* =====================================================================
   account.js – konto och molnsynk (Supabase)
   Skapa konto:  e-post → 6-siffrig kod i mejlet → välj lösenord
   Logga in:     e-post + lösenord, eller Google
   Glömt lösen:  ny kod till mejlen → välj nytt lösenord
   Data:         allt du fyller i sparas i tabellen user_data (en rad per
                 användare) och synkas automatiskt när du ändrar något.
   ===================================================================== */
(function () {
  'use strict';
  const C = window.APP_CONFIG || {};
  const App = window.App;
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const SYNCED_USER = 'hogskolevagen-synced-user';
  const LOCAL_TS = 'hogskolevagen-updated';
  const MIN_PW = 8;

  const configured = !!(C.supabaseUrl && C.supabaseAnonKey && window.supabase && window.supabase.createClient);
  const sb = configured ? window.supabase.createClient(C.supabaseUrl, C.supabaseAnonKey, {
    auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  }) : null;

  let user = null;          // inloggad användare
  let step = 'login';       // vilken vy i rutan som visas
  let email = '';           // e-post under pågående kod-flöde
  let purpose = 'signup';   // 'signup' eller 'reset'
  let busy = false;
  let syncState = 'idle';   // idle | saving | saved | error
  let lastSynced = '';
  let resendAt = 0;

  // ---------------- Hjälp ----------------
  const hasPassword = u => !!(u && ((u.user_metadata && u.user_metadata.has_password) || (u.app_metadata && (u.app_metadata.providers || []).includes('google') && !(u.app_metadata.providers || []).includes('email'))));
  const displayName = u => {
    if (!u) return '';
    const m = u.user_metadata || {};
    return (m.full_name || m.name || App.firstName() || (u.email || '').split('@')[0] || 'Konto').split(/\s+/)[0];
  };
  const validEmail = s => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
  const errText = e => {
    const m = String((e && (e.message || e.error_description)) || e || '');
    if (/invalid login credentials/i.test(m)) return 'Fel e-post eller lösenord.';
    if (/token has expired|otp.*expired|invalid.*otp|token.*invalid/i.test(m)) return 'Koden stämmer inte eller har gått ut. Be om en ny kod.';
    if (/rate limit|too many|security purposes/i.test(m)) return 'För många försök just nu. Vänta en stund och försök igen.';
    if (/signups not allowed|user not found/i.test(m)) return 'Det finns inget konto med den e-posten. Välj ”Skapa konto”.';
    if (/password.*(short|least|weak)/i.test(m)) return 'Lösenordet är för svagt – minst ' + MIN_PW + ' tecken.';
    if (/same.*password|different from the old/i.test(m)) return 'Välj ett annat lösenord än det gamla.';
    if (/fetch|network/i.test(m)) return 'Ingen kontakt med servern. Kolla din uppkoppling.';
    return m || 'Något gick fel. Försök igen.';
  };

  // ---------------- Knapp i sidhuvudet ----------------
  const btn = $('#accountBtn');
  function renderButton() {
    if (!btn) return;
    if (user && hasPassword(user)) {
      const st = { saving: '⏳ Sparar…', saved: '☁️ Sparat', error: '⚠️ Ej synkat', idle: '☁️ Synkat' }[syncState];
      btn.innerHTML = '<span class="av">' + esc(displayName(user).charAt(0).toUpperCase()) + '</span><span class="nm">' + esc(displayName(user)) + '</span><span class="st">' + st + '</span>';
      btn.title = 'Inloggad som ' + (user.email || '');
    } else {
      btn.innerHTML = '<span class="av">👤</span><span class="nm">Logga in</span><span class="st">Spara i molnet</span>';
      btn.title = 'Logga in för att spara dina uppgifter';
    }
  }
  btn && btn.addEventListener('click', () => {
    if (user && hasPassword(user)) step = 'account';
    else if (user) step = 'password';
    else if (step === 'account') step = 'login';
    open();
  });

  // ---------------- Rutan (modal) ----------------
  const modal = $('#authModal'), box = $('#authBox');
  function open() { render(); modal.classList.remove('hidden'); const f = box.querySelector('input'); if (f) setTimeout(() => f.focus(), 30); }
  function close() { if (user && !hasPassword(user)) return; modal.classList.add('hidden'); }
  modal.addEventListener('click', e => { if (e.target === modal) close(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !modal.classList.contains('hidden')) close(); });

  const field = (id, label, type, extra) => '<label class="f auth-f">' + label + '<input id="' + id + '" type="' + type + '" ' + (extra || '') + '></label>';
  const msg = (t, kind) => { const m = box.querySelector('.auth-msg'); if (m) { m.textContent = t || ''; m.className = 'auth-msg ' + (kind || ''); } };
  const googleBtn = () => C.googleLogin === false ? '' : '<button class="b google" data-a="google" type="button"><svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg> Fortsätt med Google</button><div class="or"><span>eller med e-post</span></div>';

  function render() {
    let h = '<button class="auth-x" data-a="close" aria-label="Stäng" type="button"' + (user && !hasPassword(user) ? ' hidden' : '') + '>✕</button>';
    if (!configured) {
      h += '<div class="auth-hero">🔐</div><h2>Inloggning är inte aktiverad än</h2><p class="small muted">Den som driver sidan behöver koppla in Supabase (se <code>SETUP-INLOGGNING.md</code>). Tills dess sparas allt du fyller i bara i den här webbläsaren.</p>';
      box.innerHTML = h; return;
    }
    if (step === 'login') {
      h += '<div class="auth-hero">👋</div><h2>Logga in</h2><p class="small muted">Spara dina betyg, ditt mål och din plan – och fortsätt på vilken enhet som helst.</p>' + googleBtn() +
        '<form data-f="login">' + field('aEmail', 'E-post', 'email', 'autocomplete="email" required value="' + esc(email) + '"') + field('aPw', 'Lösenord', 'password', 'autocomplete="current-password" required') +
        '<button class="b primary wide" type="submit">Logga in</button></form>' +
        '<div class="auth-links"><button class="link" data-a="to-reset" type="button">Glömt lösenordet?</button><span>Ny här? <button class="link" data-a="to-signup" type="button">Skapa konto</button></span></div>';
    } else if (step === 'signup' || step === 'reset') {
      const reset = step === 'reset';
      h += '<div class="auth-hero">' + (reset ? '🔑' : '✨') + '</div><h2>' + (reset ? 'Nytt lösenord' : 'Skapa konto') + '</h2>' +
        '<div class="steps3"><span class="on">1 E-post</span><span>2 Kod</span><span>3 Lösenord</span></div>' +
        (reset ? '' : googleBtn()) +
        '<form data-f="send">' + field('aEmail', 'Din e-post', 'email', 'autocomplete="email" required value="' + esc(email) + '"') +
        '<p class="small muted">Vi skickar en sexsiffrig kod till mejlen för att kontrollera att adressen är din.</p>' +
        '<button class="b primary wide" type="submit">Skicka kod</button></form>' +
        '<div class="auth-links"><button class="link" data-a="to-login" type="button">← Tillbaka till inloggning</button></div>';
    } else if (step === 'code') {
      h += '<div class="auth-hero">📬</div><h2>Kolla mejlen</h2>' +
        '<div class="steps3"><span class="done">1 E-post</span><span class="on">2 Kod</span><span>3 Lösenord</span></div>' +
        '<p class="small">Vi har skickat en kod till <b>' + esc(email) + '</b>. Kolla även skräpposten.</p>' +
        '<form data-f="verify"><label class="f auth-f">Kod<input id="aCode" class="code-in" inputmode="numeric" autocomplete="one-time-code" maxlength="8" pattern="[0-9]{6,8}" placeholder="123456" required></label>' +
        '<button class="b primary wide" type="submit">Verifiera</button></form>' +
        '<div class="auth-links"><button class="link" data-a="resend" type="button">Skicka ny kod</button><button class="link" data-a="to-' + purpose + '" type="button">Byt e-post</button></div>';
    } else if (step === 'password') {
      h += '<div class="auth-hero">🔒</div><h2>' + (purpose === 'reset' ? 'Välj nytt lösenord' : 'Välj ett lösenord') + '</h2>' +
        '<div class="steps3"><span class="done">1 E-post</span><span class="done">2 Kod</span><span class="on">3 Lösenord</span></div>' +
        '<p class="small">E-posten <b>' + esc((user && user.email) || email) + '</b> är verifierad ✅. Välj ett lösenord så kan du logga in med e-post och lösenord nästa gång.</p>' +
        '<form data-f="setpw">' + field('aPw', 'Lösenord (minst ' + MIN_PW + ' tecken)', 'password', 'autocomplete="new-password" minlength="' + MIN_PW + '" required') +
        '<div class="pw-meter"><i></i></div>' + field('aPw2', 'Upprepa lösenordet', 'password', 'autocomplete="new-password" required') +
        '<button class="b primary wide" type="submit">Spara lösenord</button></form>' +
        '<div class="auth-links"><button class="link" data-a="logout" type="button">Avbryt och logga ut</button></div>';
    } else if (step === 'merge') {
      h += '<div class="auth-hero">🔀</div><h2>Vilka uppgifter vill du behålla?</h2><p class="small">Du har uppgifter både i ditt konto och här i webbläsaren. Välj vilka som ska gälla:</p>' +
        '<div class="merge-grid"><button class="b wide" data-a="use-cloud" type="button">☁️ <b>Mitt konto</b><br><span class="small muted">' + esc(mergeInfo.cloud) + '</span></button>' +
        '<button class="b wide" data-a="use-local" type="button">💻 <b>Den här webbläsaren</b><br><span class="small muted">' + esc(mergeInfo.local) + '</span></button></div>';
    } else if (step === 'account') {
      h += '<div class="auth-hero">😎</div><h2>Hej ' + esc(displayName(user)) + '!</h2><p class="small">Inloggad som <b>' + esc(user.email || '') + '</b>.</p>' +
        '<div class="ok small">' + ({ saving: '⏳ Sparar dina uppgifter…', error: '⚠️ Kunde inte spara i molnet just nu – vi försöker igen när du ändrar något. Allt finns kvar i den här webbläsaren.' }[syncState] || '☁️ Dina betyg, ditt mål och din plan sparas automatiskt i ditt konto.') + '</div>' +
        '<div class="auth-links" style="margin-top:14px"><button class="b" data-a="to-change-pw" type="button">🔑 Byt lösenord</button><button class="b" data-a="logout" type="button">🚪 Logga ut</button></div>' +
        '<p class="small muted" style="margin-top:10px">När du loggar ut tas uppgifterna bort från den här webbläsaren – de finns kvar i ditt konto.</p>';
    }
    h += '<p class="auth-msg" role="status" aria-live="polite"></p>';
    box.innerHTML = h;
  }

  // ---------------- Händelser ----------------
  box.addEventListener('click', async e => {
    const a = e.target.closest('[data-a]'); if (!a || busy) return;
    const act = a.dataset.a;
    if (act === 'close') return close();
    if (act === 'to-login') { step = 'login'; return render(); }
    if (act === 'to-signup') { step = 'signup'; purpose = 'signup'; return render(); }
    if (act === 'to-reset') { step = 'reset'; purpose = 'reset'; const em = $('#aEmail'); if (em) email = em.value.trim(); return render(); }
    if (act === 'to-change-pw') { purpose = 'reset'; step = 'password'; return render(); }
    if (act === 'google') return run(async () => {
      const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname } });
      if (error) throw error;
      msg('Skickar dig till Google…');
    });
    if (act === 'resend') {
      if (Date.now() < resendAt) return msg('Vänta ' + Math.ceil((resendAt - Date.now()) / 1000) + ' sekunder innan du ber om en ny kod.', 'warn');
      return run(async () => { await sendCode(); msg('En ny kod är skickad ✉️', 'good'); });
    }
    if (act === 'logout') return run(logout);
    if (act === 'use-cloud') { finishMerge('cloud'); return; }
    if (act === 'use-local') { await run(() => finishMerge('local')); return; }
  });

  box.addEventListener('input', e => {
    if (e.target.id === 'aPw') { const s = strength(e.target.value); const bar = box.querySelector('.pw-meter i'); if (bar) { bar.style.width = (s * 25) + '%'; bar.dataset.s = s; } }
    if (e.target.id === 'aCode') e.target.value = e.target.value.replace(/\D/g, '');
  });
  const strength = p => (p.length >= MIN_PW) + (p.length >= 12) + (/[A-ZÅÄÖ]/.test(p) && /[a-zåäö]/.test(p)) + (/\d/.test(p) && /[^\w]/.test(p));

  box.addEventListener('submit', e => {
    e.preventDefault(); if (busy) return;
    const f = e.target.dataset.f;
    if (f === 'login') return run(async () => {
      email = $('#aEmail').value.trim();
      const { data, error } = await sb.auth.signInWithPassword({ email, password: $('#aPw').value });
      if (error) throw error;
      await onSignedIn(data.user);
    });
    if (f === 'send') return run(async () => {
      email = $('#aEmail').value.trim();
      if (!validEmail(email)) throw new Error('Skriv en giltig e-postadress.');
      await sendCode();
      step = 'code'; render(); msg('Koden är skickad ✉️', 'good');
    });
    if (f === 'verify') return run(async () => {
      const token = $('#aCode').value.trim();
      if (!/^\d{6,8}$/.test(token)) throw new Error('Koden består av 6 siffror.');
      const { data, error } = await sb.auth.verifyOtp({ email, token, type: 'email' });
      if (error) throw error;
      user = data.user; step = 'password'; renderButton(); render();
    });
    if (f === 'setpw') return run(async () => {
      const pw = $('#aPw').value, pw2 = $('#aPw2').value;
      if (pw.length < MIN_PW) throw new Error('Lösenordet måste vara minst ' + MIN_PW + ' tecken.');
      if (pw !== pw2) throw new Error('Lösenorden är inte likadana.');
      const { data, error } = await sb.auth.updateUser({ password: pw, data: { has_password: true } });
      if (error) throw error;
      user = data.user;
      const wasReset = purpose === 'reset';
      await onSignedIn(user);
      if (step === 'account') msg(wasReset ? 'Lösenordet är bytt ✅' : 'Klart! Ditt konto är skapat 🎉', 'good');
    });
  });

  async function run(fn) {
    busy = true; box.classList.add('busy'); msg('');
    try { await fn(); } catch (err) { msg(errText(err), 'bad'); } finally { busy = false; box.classList.remove('busy'); }
  }
  async function sendCode() {
    const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: purpose === 'signup', emailRedirectTo: location.origin + location.pathname } });
    if (error) throw error;
    resendAt = Date.now() + 60 * 1000;
  }
  async function logout() {
    await sb.auth.signOut();
    user = null; localStorage.removeItem(SYNCED_USER); localStorage.removeItem(LOCAL_TS);
    App.clearState(); // tar bort uppgifterna från den här webbläsaren och laddar om
  }

  // ---------------- Molnsynk ----------------
  const stateJSON = () => JSON.stringify(App.exportState());
  async function fetchCloud() {
    const { data, error } = await sb.from('user_data').select('data, updated_at').eq('user_id', user.id).maybeSingle();
    if (error) throw error;
    return data;
  }
  async function pushCloud() {
    if (!user || !hasPassword(user)) return;
    const json = stateJSON(); if (json === lastSynced) return;
    syncState = 'saving'; renderButton();
    const now = new Date().toISOString();
    const { error } = await sb.from('user_data').upsert({ user_id: user.id, data: JSON.parse(json), updated_at: now });
    if (error) { syncState = 'error'; renderButton(); return; }
    lastSynced = json; localStorage.setItem(LOCAL_TS, now); localStorage.setItem(SYNCED_USER, user.id);
    syncState = 'saved'; renderButton();
  }
  let timer = null;
  App.onSave(() => { localStorage.setItem(LOCAL_TS, new Date().toISOString()); if (!user || !hasPassword(user)) return; clearTimeout(timer); timer = setTimeout(pushCloud, 1200); });
  window.addEventListener('beforeunload', () => { if (timer) { clearTimeout(timer); pushCloud(); } });

  const describe = d => { if (!d) return 'tomt'; const n = (d.rows || []).filter(r => r.grade).length; const g = d.goal && d.goal.key ? 'mål satt' : 'inget mål'; const nm = d.goal && d.goal.name ? ' · ' + String(d.goal.name).slice(0, 30) : ''; return n + ' betyg · ' + g + nm; };
  let mergeInfo = {}, pendingCloud = null;

  /** Efter inloggning: hämta kontots uppgifter och slå ihop med det som finns i webbläsaren. */
  let signingIn = false;
  async function onSignedIn(u) {
    if (signingIn) return; signingIn = true;
    try { await onSignedInInner(u); } finally { signingIn = false; }
  }
  async function onSignedInInner(u) {
    user = u; renderButton();
    if (!hasPassword(user)) { step = 'password'; purpose = 'signup'; open(); return; }
    let cloud = null;
    try { cloud = await fetchCloud(); } catch (e) { syncState = 'error'; renderButton(); step = 'account'; render(); return; }
    const local = App.exportState(); const localHas = App.hasUserData();
    const sameUser = localStorage.getItem(SYNCED_USER) === user.id;
    const cloudHas = cloud && cloud.data && Object.keys(cloud.data).length > 0;
    if (cloudHas && !localHas) { localStorage.setItem(SYNCED_USER, user.id); localStorage.setItem(LOCAL_TS, cloud.updated_at); return App.importState(cloud.data); }
    if (cloudHas && localHas) {
      if (JSON.stringify(cloud.data) === JSON.stringify(local)) { lastSynced = stateJSON(); localStorage.setItem(SYNCED_USER, user.id); }
      else if (sameUser) { // samma konto som förra gången: nyast vinner
        const localTs = localStorage.getItem(LOCAL_TS) || '';
        if (cloud.updated_at > localTs) { localStorage.setItem(LOCAL_TS, cloud.updated_at); return App.importState(cloud.data); }
        await pushCloud();
      } else { pendingCloud = cloud; mergeInfo = { cloud: describe(cloud.data) + ' · ändrat ' + new Date(cloud.updated_at).toLocaleDateString('sv'), local: describe(local) }; step = 'merge'; open(); return; }
    } else if (localHas) await pushCloud();
    else lastSynced = stateJSON();
    syncState = syncState === 'error' ? 'error' : 'saved'; renderButton();
    step = 'account'; if (!modal.classList.contains('hidden')) render();
  }
  async function finishMerge(which) {
    localStorage.setItem(SYNCED_USER, user.id);
    if (which === 'cloud') { localStorage.setItem(LOCAL_TS, pendingCloud.updated_at); App.importState(pendingCloud.data); return; }
    lastSynced = ''; await pushCloud(); step = 'account'; render(); msg('Kontot har uppdaterats med uppgifterna från den här webbläsaren ✅', 'good');
  }

  // ---------------- Start ----------------
  renderButton();
  if (configured) {
    sb.auth.getSession().then(({ data }) => {
      const u = data && data.session && data.session.user;
      if (u) onSignedIn(u);
    });
    sb.auth.onAuthStateChange((ev, session) => {
      if (ev === 'SIGNED_IN' && session && session.user && (!user || user.id !== session.user.id)) onSignedIn(session.user);
      if (ev === 'SIGNED_OUT') { user = null; renderButton(); }
    });
  }
  // För tester
  window.Account = { isConfigured: () => configured, user: () => user, open: s => { if (s) step = s; open(); } };
})();

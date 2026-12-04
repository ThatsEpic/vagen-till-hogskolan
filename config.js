/* =====================================================================
   config.js – inställningar för inloggning (Supabase)
   Fyll i värdena från ditt Supabase-projekt: Project Settings → API.
   Den publika "anon"-nyckeln får ligga här – databasen skyddas av
   Row Level Security (se supabase/setup.sql). Lägg ALDRIG in
   "service_role"-nyckeln här.
   Lämnas fälten tomma fungerar appen som förut (sparar bara lokalt).
   ===================================================================== */
window.APP_CONFIG = {
  supabaseUrl: 'https://uorpdqvdkkinqfkfxppg.supabase.co',      // t.ex. 'https://abcdefghijkl.supabase.co'
  supabaseAnonKey: 'sb_publishable_PrSeEp9RrlUmeS7j3f2tPw_hZt7z1Qi',  // den långa "anon public"-nyckeln
  googleLogin: false,    // visa "Fortsätt med Google" (kräver att Google är aktiverat i Supabase)
};

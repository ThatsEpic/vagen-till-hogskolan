/* =====================================================================
   config.js – inställningar för inloggning (Supabase)
   Fyll i värdena från ditt Supabase-projekt: Project Settings → API.
   Den publika "anon"-nyckeln får ligga här – databasen skyddas av
   Row Level Security (se supabase/setup.sql). Lägg ALDRIG in
   "service_role"-nyckeln här.
   Lämnas fälten tomma fungerar appen som förut (sparar bara lokalt).
   ===================================================================== */
window.APP_CONFIG = {
  supabaseUrl: '',      // t.ex. 'https://abcdefghijkl.supabase.co'
  supabaseAnonKey: '',  // den långa "anon public"-nyckeln
  googleLogin: true,    // visa "Fortsätt med Google" (kräver att Google är aktiverat i Supabase)
};

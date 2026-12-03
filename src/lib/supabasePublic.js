import { createClient } from '@supabase/supabase-js'

// Sign-in-free client for public screens (digital signage, TV slideshow).
//
// The main client (./supabase) sends whatever sign-in is saved in this browser. A lobby TV
// that someone once signed in on kept sending that expired login with every request, and
// the database refused them all (401) instead of treating the screen as public (Robert,
// 2026-12-03: "the signage screens should be outside of a sign-in"). This client never
// reads, saves or refreshes a session, so it always asks as the public (anon) role, which
// is what signage_resolve() and the signage read policies are written for.
const key = '__supabase_public_client__'
if (!globalThis[key]) {
  globalThis[key] = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      storageKey: 'elderloop-public-screen',   // never the app's saved sign-in
    },
  })
}
export const supabasePublic = globalThis[key]

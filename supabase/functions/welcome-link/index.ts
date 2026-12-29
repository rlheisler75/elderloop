// Checks the 7-day code from a welcome email (20261229_welcome_links.sql) and, when the
// person presses Set New Password, trades it for a fresh Supabase recovery code that
// ResetPassword.jsx spends right away. Public (verify_jwt off): the person has no login yet,
// and the code is the proof.
//   { token, check: true } -> { valid }
//   { token }              -> { valid, token_hash }
// The code isn't used up here; setting the password ends it (trg_end_welcome_link).
import { createClient } from 'jsr:@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const respond = (data: object, status = 200) =>
  new Response(JSON.stringify(data), { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status })

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  try {
    const { token, check } = await req.json()
    if (typeof token !== 'string' || !/^[0-9a-f]{64}$/.test(token)) return respond({ valid: false })

    const admin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
      { auth: { autoRefreshToken: false, persistSession: false } }
    )

    const { data: email, error } = await admin.rpc('check_welcome_link', { p_token: token })
    if (error) throw error
    if (!email) return respond({ valid: false })
    if (check === true) return respond({ valid: true })

    const { data: linkData, error: linkErr } = await admin.auth.admin.generateLink({ type: 'recovery', email })
    const tokenHash = linkData?.properties?.hashed_token
    if (linkErr || !tokenHash) throw linkErr ?? new Error('No recovery code')
    return respond({ valid: true, token_hash: tokenHash })
  } catch (error) {
    // Not "expired": the page tells the person to try again
    console.error('welcome-link error:', error instanceof Error ? error.message : String(error))
    return respond({ error: 'Something went wrong' }, 500)
  }
})

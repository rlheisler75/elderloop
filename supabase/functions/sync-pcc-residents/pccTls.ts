// Client certificate for PointClickCare's server-to-server address (connect2),
// which refuses callers without one ("400 No required SSL certificate was sent").
// The same file is in sync-pcc-residents and pcc-webhook: keep both copies identical.
//
// Edge Function secrets, both PEM text:
//   PCC_TLS_CERT  the certificate, followed by any intermediate certificates
//   PCC_TLS_KEY   its private key, without a passphrase
// Neither set = calls go out without a certificate, as before. Only one set, or
// unreadable text = a clear error. Never logs or returns the values.

// Secrets pasted into a form can lose their line breaks or gain "\n" as text or
// quotes around them, so rebuild each PEM block from its contents.
export function tidyPem(raw: string): string {
  const text = raw.trim().replace(/^["']|["']$/g, '').replace(/\\r/g, '').replace(/\\n/g, '\n')
  const blocks = [...text.matchAll(/-----BEGIN ([A-Z0-9 ]+)-----([\s\S]*?)-----END \1-----/g)]
  return blocks.map(([, label, body]) => {
    const b64 = body.replace(/\s+/g, '')
    return `-----BEGIN ${label}-----\n${(b64.match(/.{1,64}/g) ?? []).join('\n')}\n-----END ${label}-----\n`
  }).join('')
}

type Fetch = (url: string, init?: RequestInit) => Promise<Response>

export function makePccFetch(rawCert: string, rawKey: string): Fetch {
  if (!rawCert.trim() && !rawKey.trim()) return (url, init) => fetch(url, init)
  if (!rawCert.trim() || !rawKey.trim()) {
    throw new Error(`PointClickCare certificate is half set up: ${rawCert.trim() ? 'PCC_TLS_KEY' : 'PCC_TLS_CERT'} is missing`)
  }
  if (/ENCRYPTED/.test(rawKey)) throw new Error('PCC_TLS_KEY has a passphrase; save the key without one')
  const cert = tidyPem(rawCert)
  const key = tidyPem(rawKey)
  if (!cert.includes('BEGIN CERTIFICATE-----')) throw new Error('PCC_TLS_CERT is not a PEM certificate')
  if (!key.includes('PRIVATE KEY-----')) throw new Error('PCC_TLS_KEY is not a PEM private key')
  let client: unknown
  try {
    // deno-lint-ignore no-explicit-any
    client = (Deno as any).createHttpClient({ cert, key })
  } catch {
    throw new Error('PointClickCare certificate could not be loaded; check that PCC_TLS_CERT and PCC_TLS_KEY belong together')
  }
  return (url, init) => fetch(url, { ...init, client } as RequestInit)
}

export const pccCertSaved = () =>
  !!(Deno.env.get('PCC_TLS_CERT') ?? '').trim() && !!(Deno.env.get('PCC_TLS_KEY') ?? '').trim()

// Built on first use, so a bad secret is reported by the call instead of
// stopping the function from starting.
let saved: Fetch | null = null
export const pccFetch: Fetch = async (url, init) => {
  saved ??= makePccFetch(Deno.env.get('PCC_TLS_CERT') ?? '', Deno.env.get('PCC_TLS_KEY') ?? '')
  return await saved(url, init)
}

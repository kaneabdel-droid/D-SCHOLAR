export const ADMIN_SESSION_COOKIE_NAME = 'demba_superadmin_session'
export const ADMIN_SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30 // 30 jours (jusqu'à déconnexion explicite)

interface AdminSessionPayload {
  email: string
  iat: number
  exp: number
}

function isAllowedAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false
  const allowed = (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
  return allowed.includes(email.toLowerCase())
}

// Utilise en priorité le secret commun à TOUS les produits DembaSolution
// (ADMIN_SESSION_SECRET si défini, sinon la paire partagée ADMIN_IDENTITY_SUPABASE_URL + ANON_KEY)
// pour que le cookie `.dembasolution.com` soit vérifiable sur SIGGIE, D-HOTEL, D-SANTÉ,
// D-PHARMA, D-FERME, D-QUINCA, D-INTRANTS, D-AGROBUSINESS, D-SCHOLAR et PCAS sans aucune
// nouvelle variable d'environnement à ajouter sur Vercel.
function getSigningSecret(): string {
  const sharedIdentity =
    process.env.ADMIN_IDENTITY_SUPABASE_URL && process.env.ADMIN_IDENTITY_SUPABASE_ANON_KEY
      ? `${process.env.ADMIN_IDENTITY_SUPABASE_URL.trim()}|${process.env.ADMIN_IDENTITY_SUPABASE_ANON_KEY.trim()}`
      : null
  const secret =
    process.env.ADMIN_SESSION_SECRET ||
    sharedIdentity ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!secret) {
    throw new Error('Aucun secret serveur disponible pour signer la session superadmin.')
  }
  return `demba-superadmin-v1:${secret}`
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function base64UrlToBytes(str: string): Uint8Array {
  const pad = str.length % 4 === 0 ? '' : '='.repeat(4 - (str.length % 4))
  const b64 = str.replace(/-/g, '+').replace(/_/g, '/') + pad
  const binary = atob(b64)
  const out = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i)
  }
  return out
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  const enc = new TextEncoder()
  return globalThis.crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  )
}

export async function createAdminSessionToken(email: string): Promise<string> {
  const now = Math.floor(Date.now() / 1000)
  const payload: AdminSessionPayload = {
    email: email.trim().toLowerCase(),
    iat: now,
    exp: now + ADMIN_SESSION_MAX_AGE_SECONDS,
  }
  const enc = new TextEncoder()
  const payloadB64 = bytesToBase64Url(enc.encode(JSON.stringify(payload)))
  const key = await importHmacKey(getSigningSecret())
  const sigBuf = await globalThis.crypto.subtle.sign('HMAC', key, enc.encode(payloadB64))
  const sigB64 = bytesToBase64Url(new Uint8Array(sigBuf))
  return `${payloadB64}.${sigB64}`
}

export async function verifyAdminSessionToken(
  token: string | undefined | null
): Promise<AdminSessionPayload | null> {
  if (!token || typeof token !== 'string') return null
  const dotIdx = token.indexOf('.')
  if (dotIdx <= 0 || dotIdx === token.length - 1) return null

  const payloadB64 = token.slice(0, dotIdx)
  const sigB64 = token.slice(dotIdx + 1)

  try {
    const enc = new TextEncoder()
    const key = await importHmacKey(getSigningSecret())
    const sigBytes = base64UrlToBytes(sigB64)
    const valid = await globalThis.crypto.subtle.verify(
      'HMAC',
      key,
      sigBytes.buffer as ArrayBuffer,
      enc.encode(payloadB64)
    )
    if (!valid) return null

    const decoded = new TextDecoder().decode(base64UrlToBytes(payloadB64))
    const payload = JSON.parse(decoded) as AdminSessionPayload
    if (!payload?.email || typeof payload.exp !== 'number') return null
    if (payload.exp < Math.floor(Date.now() / 1000)) return null
    if (!isAllowedAdminEmail(payload.email)) return null

    return payload
  } catch {
    return null
  }
}

export function isDembaDomainHost(host: string | null | undefined): boolean {
  if (!host) return false
  const hostname = host.split(':')[0].toLowerCase()
  return hostname === 'dembasolution.com' || hostname.endsWith('.dembasolution.com')
}

export function getAdminSessionCookieOptions(host?: string | null) {
  const onDembaDomain = isDembaDomainHost(host)
  const isLocal = Boolean(host && (host.startsWith('localhost') || host.startsWith('127.0.0.1')))
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: !isLocal,
    path: '/',
    maxAge: ADMIN_SESSION_MAX_AGE_SECONDS,
    ...(onDembaDomain ? { domain: '.dembasolution.com' } : {}),
  }
}

// src/lib/admin-auth.ts
export const ADMIN_COOKIE_NAME = 'dietbox_admin_token'

export interface AdminSessionPayload {
  id: string | number
  full_name: string
  email: string
  role: string
  exp: number
}

function getSecret(): string {
  return (
    process.env.ADMIN_SESSION_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    'dietbox-admin-secret-2026'
  )
}

function toBase64Url(bytes: Uint8Array): string {
  let str = ''
  bytes.forEach((b) => {
    str += String.fromCharCode(b)
  })
  return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4)
  const bin = atob(padded)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

async function signHmac(data: string): Promise<string> {
  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(getSecret()),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  )
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(data))
  return toBase64Url(new Uint8Array(sig))
}

export async function createAdminToken(
  user: Omit<AdminSessionPayload, 'exp'>,
  ttlSeconds = 60 * 60 * 24 * 7
): Promise<string> {
  const payload: AdminSessionPayload = {
    ...user,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  }
  const encoded = toBase64Url(new TextEncoder().encode(JSON.stringify(payload)))
  const sig = await signHmac(encoded)
  return `${encoded}.${sig}`
}

export async function verifyAdminToken(token?: string | null): Promise<AdminSessionPayload | null> {
  if (!token || !token.includes('.')) return null
  try {
    const [encoded, sig] = token.split('.')
    if (!encoded || !sig) return null
    const expected = await signHmac(encoded)
    if (sig !== expected) return null
    const json = new TextDecoder().decode(fromBase64Url(encoded))
    const parsed = JSON.parse(json) as AdminSessionPayload
    if (!parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) return null
    return parsed
  } catch {
    return null
  }
}

export function getCookieFromHeader(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null
  const parts = cookieHeader.split(';')
  for (const part of parts) {
    const [k, ...v] = part.trim().split('=')
    if (k === name) return decodeURIComponent(v.join('='))
  }
  return null
}

export async function getAdminSessionFromRequest(
  request: Request
): Promise<AdminSessionPayload | null> {
  const token = getCookieFromHeader(request.headers.get('cookie'), ADMIN_COOKIE_NAME)
  return verifyAdminToken(token)
}
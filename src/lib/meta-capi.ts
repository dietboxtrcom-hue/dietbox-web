// src/lib/meta-capi.ts
import crypto from 'crypto'

const DEFAULT_PIXEL_ID = '1047286062739040'
const DEFAULT_API_VERSION = 'v22.0'

export interface MetaCapiUserInput {
  email?: string
  phone?: string
  first_name?: string
  last_name?: string
  city?: string
  zip?: string
  country?: string
  external_id?: string
  fbp?: string
  fbc?: string
  client_ip_address?: string
  client_user_agent?: string
}

export interface MetaCapiEventInput {
  event_name: string
  event_id: string
  event_source_url: string
  event_time?: number
  user_data?: MetaCapiUserInput
  custom_data?: Record<string, any>
}

function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex')
}

function normalizePhone(phone?: string): string | null {
  if (!phone) return null
  let digits = String(phone).replace(/\D/g, '')
  if (!digits) return null
  if (digits.startsWith('0090')) digits = digits.slice(2)
  else if (digits.startsWith('0')) digits = `90${digits.slice(1)}`
  else if (digits.length === 10 && digits.startsWith('5')) digits = `90${digits}`
  return digits.length >= 10 ? digits : null
}

function normalizeNameOrCity(val?: string): string | null {
  if (!val) return null
  const cleaned = String(val)
    .trim()
    .toLocaleLowerCase('tr-TR')
    .replace(/[^\p{L}\p{N}]/gu, '')
  return cleaned || null
}

function cleanCustomData(obj?: Record<string, any>): Record<string, any> | undefined {
  if (!obj || typeof obj !== 'object') return undefined
  const out: Record<string, any> = {}

  for (const [k, v] of Object.entries(obj)) {
    if (v === null || v === undefined || v === '') continue
    if (Array.isArray(v)) {
      const cleaned = v
        .map((el) => (el && typeof el === 'object' ? cleanCustomData(el) : el))
        .filter((el) => el !== null && el !== undefined && el !== '')
      if (cleaned.length > 0) out[k] = cleaned
      continue
    }
    if (typeof v === 'object') {
      const nested = cleanCustomData(v)
      if (nested && Object.keys(nested).length > 0) out[k] = nested
      continue
    }
    out[k] = v
  }

  return Object.keys(out).length > 0 ? out : undefined
}

function buildMetaUserData(input?: MetaCapiUserInput): Record<string, any> {
  const userData: Record<string, any> = {}
  if (!input) return userData

  // Hash'lenmeyen alanlar
  if (input.client_ip_address) userData.client_ip_address = input.client_ip_address
  if (input.client_user_agent) userData.client_user_agent = input.client_user_agent
  if (input.fbp) userData.fbp = input.fbp
  if (input.fbc) userData.fbc = input.fbc

  // SHA-256 hash'lenen alanlar
  const email = input.email?.trim().toLowerCase()
  if (email && email.includes('@')) userData.em = [sha256(email)]

  const phone = normalizePhone(input.phone)
  if (phone) userData.ph = [sha256(phone)]

  const fn = normalizeNameOrCity(input.first_name)
  if (fn) userData.fn = [sha256(fn)]

  const ln = normalizeNameOrCity(input.last_name)
  if (ln) userData.ln = [sha256(ln)]

  const ct = normalizeNameOrCity(input.city)
  if (ct) userData.ct = [sha256(ct)]

  const zp = input.zip?.trim().toLowerCase().replace(/[\s-]/g, '')
  if (zp) userData.zp = [sha256(zp)]

  const country = (input.country || (email || phone ? 'tr' : '')).trim().toLowerCase().slice(0, 2)
  if (country.length === 2) userData.country = [sha256(country)]

  const extId = input.external_id ? String(input.external_id).trim() : ''
  if (extId) userData.external_id = [sha256(extId)]

  return userData
}

export async function sendMetaCapiEvent(event: MetaCapiEventInput) {
  const token = process.env.META_CAPI_TOKEN
  if (!token) {
    return { skipped: true, reason: 'META_CAPI_TOKEN tanımlı değil' }
  }

  const pixelId = process.env.META_PIXEL_ID || DEFAULT_PIXEL_ID
  const apiVersion = process.env.META_CAPI_API_VERSION || DEFAULT_API_VERSION
  const testEventCode = process.env.META_CAPI_TEST_CODE?.trim()

  const payloadEvent: Record<string, any> = {
    event_name: event.event_name,
    event_time: event.event_time || Math.floor(Date.now() / 1000),
    event_id: String(event.event_id),
    action_source: 'website',
    event_source_url: event.event_source_url,
    user_data: buildMetaUserData(event.user_data),
  }

  const cleanedCustom = cleanCustomData(event.custom_data)
  if (cleanedCustom) {
    payloadEvent.custom_data = cleanedCustom
  }

  const body: Record<string, any> = {
    data: [payloadEvent],
  }
  if (testEventCode) {
    body.test_event_code = testEventCode
  }

  const endpoint = `https://graph.facebook.com/${apiVersion}/${pixelId}/events?access_token=${encodeURIComponent(
    token
  )}`

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })

  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    console.error('Meta CAPI hatası:', res.status, JSON.stringify(data))
    return { ok: false, status: res.status, error: data }
  }

  return { ok: true, data }
}
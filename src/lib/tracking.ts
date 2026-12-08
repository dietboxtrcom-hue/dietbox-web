// src/lib/tracking.ts
'use client'

export const CONSENT_STORAGE_KEY = 'dietbox_cookie_consent_v2'

export interface ConsentPreferences {
  analytics: boolean
  marketing: boolean
  updatedAt?: string
}

export interface TrackingItem {
  item_id: string
  item_name: string
  item_brand?: string
  item_category?: string
  item_variant?: string
  price: number
  quantity: number
}

export interface TrackingUserData {
  email?: string
  phone?: string
  first_name?: string
  last_name?: string
  city?: string
  zip?: string
  country?: string
  external_id?: string
}

declare global {
  interface Window {
    dataLayer?: Record<string, any>[]
    gtag?: (...args: any[]) => void
  }
}

export function generateEventId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `evt-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

export function getStoredConsent(): ConsentPreferences | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(CONSENT_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (typeof parsed?.analytics === 'boolean' && typeof parsed?.marketing === 'boolean') {
      return parsed
    }
    return null
  } catch {
    return null
  }
}

export function hasMarketingConsent(): boolean {
  const c = getStoredConsent()
  return Boolean(c?.marketing)
}

export function applyGtagConsentUpdate(prefs: ConsentPreferences) {
  if (typeof window === 'undefined') return
  window.dataLayer = window.dataLayer || []
  const gtagFn =
    typeof window.gtag === 'function'
      ? window.gtag
      : function (...args: any[]) {
          window.dataLayer!.push(args as any)
        }

  gtagFn('consent', 'update', {
    ad_storage: prefs.marketing ? 'granted' : 'denied',
    ad_user_data: prefs.marketing ? 'granted' : 'denied',
    ad_personalization: prefs.marketing ? 'granted' : 'denied',
    analytics_storage: prefs.analytics ? 'granted' : 'denied',
  })
}

export function saveConsentPreferences(prefs: ConsentPreferences) {
  if (typeof window === 'undefined') return
  const record: ConsentPreferences = {
    analytics: Boolean(prefs.analytics),
    marketing: Boolean(prefs.marketing),
    updatedAt: new Date().toISOString(),
  }
  try {
    window.localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(record))
  } catch {}
  applyGtagConsentUpdate(record)
  window.dispatchEvent(new CustomEvent('dietbox:consent-updated', { detail: record }))
}

function getCookie(name: string): string | undefined {
  if (typeof document === 'undefined') return undefined
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`))
  return match ? decodeURIComponent(match[1]) : undefined
}

export function captureFbclidFromUrl() {
  if (typeof window === 'undefined') return
  try {
    const params = new URLSearchParams(window.location.search)
    const fbclid = params.get('fbclid')
    if (fbclid) {
      const fbc = `fb.1.${Date.now()}.${fbclid}`
      window.sessionStorage.setItem('dietbox_fbc', fbc)
    }
  } catch {}
}

export function getMetaCookies(): { fbp?: string; fbc?: string } {
  if (typeof window === 'undefined') return {}
  const fbp = getCookie('_fbp')
  let fbc = getCookie('_fbc')
  if (!fbc) {
    try {
      const params = new URLSearchParams(window.location.search)
      const fbclid = params.get('fbclid')
      if (fbclid) {
        fbc = `fb.1.${Date.now()}.${fbclid}`
        window.sessionStorage.setItem('dietbox_fbc', fbc)
      } else {
        fbc = window.sessionStorage.getItem('dietbox_fbc') || undefined
      }
    } catch {}
  }
  return cleanObject({ fbp, fbc })
}

export function normalizePhoneTR(phone?: string | null): string | undefined {
  if (!phone) return undefined
  let digits = String(phone).replace(/\D/g, '')
  if (!digits) return undefined
  if (digits.startsWith('0090')) digits = digits.slice(2)
  else if (digits.startsWith('0')) digits = `90${digits.slice(1)}`
  else if (digits.length === 10 && digits.startsWith('5')) digits = `90${digits}`
  return digits.length >= 10 ? digits : undefined
}

export function splitFullName(fullName?: string | null): {
  first_name?: string
  last_name?: string
} {
  const parts = String(fullName || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  if (parts.length === 0) return {}
  if (parts.length === 1) return { first_name: parts[0].toLocaleLowerCase('tr-TR') }
  const last = parts.pop()!
  return {
    first_name: parts.join(' ').toLocaleLowerCase('tr-TR'),
    last_name: last.toLocaleLowerCase('tr-TR'),
  }
}

export function cleanObject<T extends Record<string, any>>(obj: T): Partial<T> {
  const out: Record<string, any> = {}
  Object.entries(obj || {}).forEach(([k, v]) => {
    if (v === null || v === undefined || v === '') return
    if (Array.isArray(v)) {
      const cleanedArr = v
        .map((el) => (el && typeof el === 'object' ? cleanObject(el) : el))
        .filter((el) => el !== null && el !== undefined && el !== '')
      if (cleanedArr.length > 0) out[k] = cleanedArr
      return
    }
    if (typeof v === 'object') {
      const nested = cleanObject(v)
      if (Object.keys(nested).length > 0) out[k] = nested
      return
    }
    out[k] = v
  })
  return out as Partial<T>
}

function pushDataLayer(payload: Record<string, any>, clearEcommerce = false) {
  if (typeof window === 'undefined') return
  window.dataLayer = window.dataLayer || []
  if (clearEcommerce) {
    window.dataLayer.push({ ecommerce: null })
  }
  window.dataLayer.push(cleanObject(payload))
}

function sendMetaCapiAsync(params: {
  event_name: string
  event_id: string
  custom_data?: Record<string, any>
  user_data?: TrackingUserData
}) {
  if (typeof window === 'undefined') return
  if (!hasMarketingConsent()) return

  const { fbp, fbc } = getMetaCookies()
  const body = cleanObject({
    event_name: params.event_name,
    event_id: params.event_id,
    event_source_url: window.location.href,
    fbp,
    fbc,
    user_data: params.user_data,
    custom_data: params.custom_data,
  })

  fetch('/api/meta-event', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    keepalive: true,
  }).catch(() => {})
}

function buildEcommercePayload(items: TrackingItem[], value: number) {
  const cleanItems = items.map((it) =>
    cleanObject({
      item_id: String(it.item_id),
      item_name: it.item_name,
      item_brand: it.item_brand || 'DietBox',
      item_category: it.item_category,
      item_variant: it.item_variant,
      price: Number(Number(it.price || 0).toFixed(2)),
      quantity: Math.max(1, Number(it.quantity || 1)),
    })
  )

  const content_ids = cleanItems.map((it) => String(it.item_id))
  const contents = cleanItems.map((it) => ({
    id: String(it.item_id),
    quantity: Number(it.quantity || 1),
    item_price: Number(it.price || 0),
  }))
  const num_items = cleanItems.reduce((sum, it) => sum + Number(it.quantity || 1), 0)

  return {
    currency: 'TRY',
    value: Number(Number(value || 0).toFixed(2)),
    items: cleanItems,
    content_ids,
    content_type: 'product',
    contents,
    num_items,
  }
}

// 1. PAGE VIEW
export function trackPageView() {
  if (typeof window === 'undefined') return
  const event_id = generateEventId()
  pushDataLayer({
    event: 'page_view',
    event_id,
    page_location: window.location.href,
    page_title: document.title,
  })
  sendMetaCapiAsync({ event_name: 'PageView', event_id })
}

// 2. VIEW ITEM
export function trackViewItem(item: TrackingItem) {
  const event_id = generateEventId()
  const value = Number(item.price || 0) * Math.max(1, Number(item.quantity || 1))
  const ecommerce = buildEcommercePayload([item], value)

  pushDataLayer({ event: 'view_item', event_id, ecommerce }, true)
  sendMetaCapiAsync({
    event_name: 'ViewContent',
    event_id,
    custom_data: {
      content_ids: ecommerce.content_ids,
      content_type: 'product',
      content_name: item.item_name,
      value: ecommerce.value,
      currency: 'TRY',
    },
  })
}

// 3. ADD TO CART
export function trackAddToCart(item: TrackingItem, totalValue?: number) {
  const event_id = generateEventId()
  const value =
    totalValue != null
      ? Number(totalValue)
      : Number(item.price || 0) * Math.max(1, Number(item.quantity || 1))
  const ecommerce = buildEcommercePayload([item], value)

  pushDataLayer({ event: 'add_to_cart', event_id, ecommerce }, true)
  sendMetaCapiAsync({
    event_name: 'AddToCart',
    event_id,
    custom_data: {
      content_ids: ecommerce.content_ids,
      content_type: 'product',
      contents: ecommerce.contents,
      value: ecommerce.value,
      currency: 'TRY',
    },
  })
}

// 4. BEGIN CHECKOUT
export function trackBeginCheckout(items: TrackingItem[], totalValue: number) {
  const event_id = generateEventId()
  const ecommerce = buildEcommercePayload(items, totalValue)

  pushDataLayer({ event: 'begin_checkout', event_id, ecommerce }, true)
  sendMetaCapiAsync({
    event_name: 'InitiateCheckout',
    event_id,
    custom_data: {
      content_ids: ecommerce.content_ids,
      content_type: 'product',
      contents: ecommerce.contents,
      num_items: ecommerce.num_items,
      value: ecommerce.value,
      currency: 'TRY',
    },
  })
}

// 5. ADD PAYMENT INFO
export function trackAddPaymentInfo(
  items: TrackingItem[],
  totalValue: number,
  paymentType: 'kredi_karti' | 'havale'
) {
  const event_id = generateEventId()
  const ecommerce = {
    ...buildEcommercePayload(items, totalValue),
    payment_type: paymentType,
  }

  pushDataLayer({ event: 'add_payment_info', event_id, ecommerce }, true)
  sendMetaCapiAsync({
    event_name: 'AddPaymentInfo',
    event_id,
    custom_data: {
      content_ids: ecommerce.content_ids,
      contents: ecommerce.contents,
      value: ecommerce.value,
      currency: 'TRY',
    },
  })
}

// 6. PURCHASE (Sayfa yenilemede çift gönderim korumalı, event_id = transactionId)
export function trackPurchase(params: {
  transactionId: string
  items: TrackingItem[]
  value: number
  shipping?: number
  tax?: number
  coupon?: string
  userData?: TrackingUserData
}) {
  if (typeof window === 'undefined' || !params.transactionId) return
  const dedupeKey = `dietbox_purchase_tracked_${params.transactionId}`
  try {
    if (window.localStorage.getItem(dedupeKey)) return
    window.localStorage.setItem(dedupeKey, new Date().toISOString())
  } catch {}

  const event_id = String(params.transactionId)
  const baseEcom = buildEcommercePayload(params.items, params.value)
  const ecommerce = cleanObject({
    transaction_id: event_id,
    ...baseEcom,
    tax: params.tax != null ? Number(Number(params.tax).toFixed(2)) : undefined,
    shipping: params.shipping != null ? Number(Number(params.shipping).toFixed(2)) : 0,
    coupon: params.coupon || undefined,
  })

  const normalizedUser = params.userData
    ? cleanObject({
        email: params.userData.email?.trim().toLowerCase(),
        phone: normalizePhoneTR(params.userData.phone),
        first_name: params.userData.first_name?.trim().toLocaleLowerCase('tr-TR'),
        last_name: params.userData.last_name?.trim().toLocaleLowerCase('tr-TR'),
        city: params.userData.city?.trim().toLocaleLowerCase('tr-TR'),
        country: params.userData.country || 'tr',
      })
    : undefined

  pushDataLayer(
    {
      event: 'purchase',
      event_id,
      ecommerce,
      user_data: normalizedUser,
    },
    true
  )

  sendMetaCapiAsync({
    event_name: 'Purchase',
    event_id,
    user_data: params.userData,
    custom_data: {
      order_id: event_id,
      content_ids: baseEcom.content_ids,
      content_type: 'product',
      contents: baseEcom.contents,
      num_items: baseEcom.num_items,
      value: baseEcom.value,
      currency: 'TRY',
    },
  })
}

// 7. GENERATE LEAD
export function trackGenerateLead(formName: string, userData?: TrackingUserData) {
  const event_id = generateEventId()
  const normalizedUser = userData
    ? cleanObject({
        email: userData.email?.trim().toLowerCase(),
        phone: normalizePhoneTR(userData.phone),
        first_name: userData.first_name?.trim().toLocaleLowerCase('tr-TR'),
        last_name: userData.last_name?.trim().toLocaleLowerCase('tr-TR'),
      })
    : undefined

  pushDataLayer({
    event: 'generate_lead',
    event_id,
    form_name: formName,
    user_data: normalizedUser,
  })

  sendMetaCapiAsync({
    event_name: 'Lead',
    event_id,
    user_data: userData,
    custom_data: { content_name: formName },
  })
}

// 8. CONTACT (WhatsApp / Instagram tıklaması)
export function trackContact(channel: 'whatsapp' | 'instagram') {
  const event_id = generateEventId()
  pushDataLayer({
    event: 'contact',
    event_id,
    contact_channel: channel,
  })

  sendMetaCapiAsync({
    event_name: 'Contact',
    event_id,
    custom_data: { contact_channel: channel },
  })
}
// scripts/wc-demo-import.mjs
import fs from 'fs'
import path from 'path'
import crypto from 'crypto'
import { createClient } from '@supabase/supabase-js'

// .env.local dosyasını otomatik yükle
function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), '.env.local')
  if (!fs.existsSync(envPath)) {
    throw new Error('.env.local dosyası bulunamadı.')
  }
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/)
  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eqIdx = trimmed.indexOf('=')
    if (eqIdx === -1) continue
    const key = trimmed.slice(0, eqIdx).trim()
    const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '')
    if (!process.env[key]) process.env[key] = val
  }
}

loadEnvLocal()

const WC_URL = (process.env.WC_STORE_URL || '').replace(/\/$/, '')
const WC_KEY = process.env.WC_CONSUMER_KEY
const WC_SECRET = process.env.WC_CONSUMER_SECRET
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY

if (!WC_URL || !WC_KEY || !WC_SECRET) {
  throw new Error('WC_STORE_URL, WC_CONSUMER_KEY veya WC_CONSUMER_SECRET eksik.')
}
if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) {
  throw new Error('NEXT_PUBLIC_SUPABASE_URL veya SUPABASE_SERVICE_ROLE_KEY eksik.')
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
})

const DEMO_BATCH = 'wc_demo_25'
const LIMIT = 25

async function wcGet(endpoint, params = {}) {
  const url = new URL(`${WC_URL}/wp-json/wc/v3/${endpoint}`)
  url.searchParams.set('consumer_key', WC_KEY)
  url.searchParams.set('consumer_secret', WC_SECRET)
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, String(v))
  }

  const res = await fetch(url.toString())
  if (!res.ok) {
    const text = await res.text()
    throw new Error(`WooCommerce API Hatası (${res.status}): ${text.slice(0, 300)}`)
  }
  return res.json()
}

function normalizeTR(str) {
  return String(str || '').trim().toLocaleLowerCase('tr-TR')
}

function matchDistrict(rawText, districts) {
  const hay = normalizeTR(rawText)
  if (!hay) return null
  return (
    districts.find((d) => hay === normalizeTR(d.name)) ||
    districts.find((d) => hay.includes(normalizeTR(d.name))) ||
    null
  )
}

function extractDurationDays(title, metaList = []) {
  const text = `${title} ${metaList.map((m) => `${m.key} ${m.value}`).join(' ')}`
  const match = text.match(/(\d{1,2})\s*(günlük|gunluk|gün|gun)/i)
  if (match) return Number(match[1])
  return 14
}

async function run() {
  console.log('1) Supabase ilçe listesi ve mevcut kullanıcılar çekiliyor...')
  const { data: districts = [] } = await supabase
    .from('districts')
    .select('id, city_id, name')
    .eq('is_active', true)

  const { data: existingUsersData } = await supabase.auth.admin.listUsers({
    page: 1,
    perPage: 1000,
  })
  const existingEmailSet = new Set(
    (existingUsersData?.users || []).map((u) => normalizeTR(u.email))
  )

  console.log(`2) WooCommerce'ten son ${LIMIT} müşteri çekiliyor...`)
  const wcCustomers = await wcGet('customers', {
    per_page: LIMIT,
    orderby: 'registered_date',
    order: 'desc',
    role: 'all',
  })

  let importedUsers = 0
  let skippedUsers = 0
  const sampleImportedEmails = []

  for (const c of wcCustomers) {
    const email = normalizeTR(c.email)
    if (!email) {
      skippedUsers++
      continue
    }
    if (existingEmailSet.has(email)) {
      console.log(`   - Atlandı (zaten kayıtlı): ${email}`)
      skippedUsers++
      continue
    }

    const fullName =
      `${c.first_name || c.billing?.first_name || ''} ${
        c.last_name || c.billing?.last_name || ''
      }`.trim() || c.username || 'DietBox Üyesi'

    const phone = String(c.billing?.phone || '').trim()
    const rawAddress = [c.billing?.address_1, c.billing?.address_2].filter(Boolean).join(' ').trim()
    const distMatch =
      matchDistrict(c.billing?.city, districts) ||
      matchDistrict(c.billing?.address_2, districts) ||
      matchDistrict(rawAddress, districts)

    const randomPass = `DbLegacy!${crypto.randomBytes(8).toString('hex')}`

    const { data: created, error: createErr } = await supabase.auth.admin.createUser({
      email,
      password: randomPass,
      email_confirm: true,
      user_metadata: {
        full_name: fullName,
        phone,
        wc_customer_id: c.id,
        demo_batch: DEMO_BATCH,
      },
    })

    if (createErr || !created?.user) {
      console.log(`   ! Kullanıcı oluşturulamadı (${email}): ${createErr?.message}`)
      skippedUsers++
      continue
    }

    const { error: profErr } = await supabase.from('profiles').upsert(
      {
        id: created.user.id,
        full_name: fullName,
        email,
        phone,
        city: 'İstanbul',
        city_id: distMatch?.city_id || 1,
        district: distMatch?.name || c.billing?.city || '',
        district_id: distMatch?.id || null,
        full_address: rawAddress,
        company_name: c.billing?.company || '',
        invoice_type: c.billing?.company ? 'corporate' : 'individual',
        needs_password_reset: true,
      },
      { onConflict: 'id' }
    )

    if (profErr) {
      console.log(`   ! Profil yazılamadı (${email}): ${profErr.message}`)
    } else {
      importedUsers++
      existingEmailSet.add(email)
      if (sampleImportedEmails.length < 5) sampleImportedEmails.push(email)
    }
  }

  console.log(`\n3) WooCommerce'ten son ${LIMIT} sipariş çekiliyor...`)
  const wcOrders = await wcGet('orders', {
    per_page: LIMIT,
    orderby: 'date',
    order: 'desc',
  })

  let importedOrders = 0
  let skippedOrders = 0

  for (const o of wcOrders) {
    const orderNumber = `DEMO-WC-${o.id}`
    const { data: exists } = await supabase
      .from('orders')
      .select('id')
      .eq('order_number', orderNumber)
      .maybeSingle()

    if (exists) {
      skippedOrders++
      continue
    }

    const fullName =
      `${o.billing?.first_name || ''} ${o.billing?.last_name || ''}`.trim() || 'Misafir Müşteri'
    const email = normalizeTR(o.billing?.email) || null
    const phone = String(o.billing?.phone || '').trim() || '-'
    const rawAddress = [o.billing?.address_1, o.billing?.address_2].filter(Boolean).join(' ').trim()
    const distMatch =
      matchDistrict(o.billing?.city, districts) || matchDistrict(rawAddress, districts)

    const firstItem = o.line_items?.[0]
    const pkgTitle =
      o.line_items?.map((i) => i.name).filter(Boolean).join(' + ') || 'WooCommerce Paketi'
    const durationDays = extractDurationDays(pkgTitle, firstItem?.meta_data || [])
    const orderDate = String(o.date_created || new Date().toISOString()).slice(0, 10)
    const grandTotal = Number(o.total || 0)

    const { error: ordErr } = await supabase.from('orders').insert({
      order_number: orderNumber,
      customer_name: fullName,
      customer_phone: phone,
      customer_email: email,
      city_name: 'İstanbul',
      district_name: distMatch?.name || o.billing?.city || 'İstanbul',
      neighborhood_name: '',
      full_address: rawAddress || '-',
      package_title: pkgTitle.slice(0, 220),
      duration_days: durationDays,
      delivery_schedule_type: 'every_day_sat_double',
      start_date: orderDate,
      estimated_end_date: orderDate,
      package_subtotal: grandTotal,
      logistics_fee_total: Number(o.shipping_total || 0),
      addons_total: 0,
      grand_total: grandTotal,
      payment_method: o.payment_method === 'bacs' ? 'eft' : 'paytr',
      payment_status: ['completed', 'processing'].includes(o.status) ? 'paid' : 'pending',
      order_note: o.customer_note || null,
      invoice_type: o.billing?.company ? 'corporate' : 'individual',
      invoice_details: {
        wc_order_id: o.id,
        wc_status: o.status,
        demo_batch: DEMO_BATCH,
      },
      status: 'completed', // Geçmiş sipariş: mutfak/kurye listesini etkilemez
    })

    if (ordErr) {
      console.log(`   ! Sipariş yazılamadı (${orderNumber}): ${ordErr.message}`)
      skippedOrders++
    } else {
      importedOrders++
    }
  }

  console.log('\n================= DEMO AKTARIM ÖZETİ =================')
  console.log(`Aktarılan Müşteri : ${importedUsers} (Atlanan: ${skippedUsers})`)
  console.log(`Aktarılan Sipariş : ${importedOrders} (Atlanan: ${skippedOrders})`)
  if (sampleImportedEmails.length > 0) {
    console.log('\n/giris ekranında eski üye şifre uyarısını test etmek için örnek mailler:')
    sampleImportedEmails.forEach((em) => console.log(`  -> ${em}`))
  }
  console.log('======================================================\n')
}

run().catch((err) => {
  console.error('HATA:', err.message)
  process.exit(1)
})
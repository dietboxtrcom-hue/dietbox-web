// scripts/wc-full-migration.mjs
import fs from 'fs'
import path from 'path'
import crypto from 'crypto'
import { createClient } from '@supabase/supabase-js'

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), '.env.local')
  if (!fs.existsSync(envPath)) throw new Error('.env.local dosyası bulunamadı.')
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

const args = process.argv.slice(2)
const DRY_RUN = args.includes('--dry-run')
const SKIP_DELIVERIES = args.includes('--no-deliveries')
const limitArg = args.find((a) => a.startsWith('--limit='))
const sinceArg = args.find((a) => a.startsWith('--since='))
const MAX_LIMIT = limitArg ? Number(limitArg.split('=')[1]) : Infinity
const SINCE_DATE = sinceArg ? sinceArg.split('=')[1] : null // Örn: --since=2025-01-01

const WC_URL = (process.env.WC_STORE_URL || '').replace(/\/$/, '')
const WC_KEY = process.env.WC_CONSUMER_KEY
const WC_SECRET = process.env.WC_CONSUMER_SECRET
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
})

const normalizeTR = (s) => String(s || '').trim().toLocaleLowerCase('tr-TR')

function getTodayIstanbulStr() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Istanbul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date())
  const get = (t) => parts.find((p) => p.type === t)?.value || '01'
  return `${get('year')}-${get('month')}-${get('day')}`
}

async function wcFetchAll(endpoint, extraParams = {}) {
  const results = []
  let page = 1
  const perPage = Math.min(100, MAX_LIMIT)

  while (results.length < MAX_LIMIT) {
    const url = new URL(`${WC_URL}/wp-json/wc/v3/${endpoint}`)
    url.searchParams.set('consumer_key', WC_KEY)
    url.searchParams.set('consumer_secret', WC_SECRET)
    url.searchParams.set('per_page', String(perPage))
    url.searchParams.set('page', String(page))
    for (const [k, v] of Object.entries(extraParams)) {
      url.searchParams.set(k, String(v))
    }

    const res = await fetch(url.toString())
    if (!res.ok) {
      const text = await res.text()
      throw new Error(
        `WooCommerce API Hatası (${endpoint} p${page} - ${res.status}): ${text.slice(0, 200)}`
      )
    }
    const batch = await res.json()
    if (!Array.isArray(batch) || batch.length === 0) break

    results.push(...batch)
    console.log(`   [${endpoint}] Sayfa ${page} çekildi (Toplam: ${results.length})`)
    if (batch.length < perPage) break
    page++
  }

  return results.slice(0, MAX_LIMIT)
}

function getMeta(metaList, key) {
  if (!Array.isArray(metaList)) return ''
  const found = metaList.find((m) => m.key === key)
  return found?.value ?? ''
}

function parseStartDate(order) {
  const ts = getMeta(order.meta_data, '_orddd_timestamp')
  if (ts && !Number.isNaN(Number(ts)) && Number(ts) > 1000000000) {
    const d = new Date(Number(ts) * 1000)
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Istanbul',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(d)
    const get = (t) => parts.find((p) => p.type === t)?.value || '01'
    return `${get('year')}-${get('month')}-${get('day')}`
  }

  const rawStr =
    getMeta(order.meta_data, '_orddd_delivery_date') ||
    getMeta(order.meta_data, 'Paket Başlangıç Tarihi : ')
  if (rawStr) {
    const parsed = new Date(rawStr)
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString().slice(0, 10)
    }
  }

  return String(order.date_created || new Date().toISOString()).slice(0, 10)
}

function parseScheduleType(raw) {
  const s = normalizeTR(raw)
  if (s.includes('hafta içi') || s.includes('hafta ici') || s.includes('pazartesi - cuma')) {
    return 'weekdays_only'
  }
  if (s.includes('pazar hariç') || s.includes('pazar haric')) {
    return 'except_sunday'
  }
  return 'every_day_sat_double'
}

function parseTmEpoData(lineItems = []) {
  const entries = []
  for (const item of lineItems) {
    const tmMeta = (item.meta_data || []).find((m) => m.key === '_tmcartepo_data')
    if (Array.isArray(tmMeta?.value)) {
      for (const opt of tmMeta.value) {
        if (opt && (opt.name || opt.value)) {
          entries.push({
            name: String(opt.name || opt.section_label || '').trim(),
            value: String(opt.value || '').trim(),
          })
        }
      }
    }
  }
  return entries
}

function extractDurationDays(title, tmEntries = []) {
  const combined = `${title} ${tmEntries.map((e) => `${e.name} ${e.value}`).join(' ')}`
  const m = combined.match(/(\d{1,2})\s*(günlük|gunluk|gün|gun)/i)
  if (m) return Number(m[1])
  return 14
}

function matchDistrict(candidates, districts) {
  for (const raw of candidates) {
    const hay = normalizeTR(raw)
    if (!hay) continue
    const exact = districts.find((d) => hay === normalizeTR(d.name))
    if (exact) return exact
    const partial = districts.find((d) => hay.includes(normalizeTR(d.name)))
    if (partial) return partial
  }
  return null
}

function matchNeighborhood(candidates, districtId, neighborhoods) {
  const pool = districtId
    ? neighborhoods.filter((n) => Number(n.district_id) === Number(districtId))
    : neighborhoods

  for (const raw of candidates) {
    const hay = normalizeTR(raw).replace(/\s*(mah\.|mahallesi|mh\.)\s*/gi, ' ').trim()
    if (!hay) continue
    const exact = pool.find((n) => {
      const nClean = normalizeTR(n.name).replace(/\s*(mah\.|mahallesi|mh\.)\s*/gi, ' ').trim()
      return hay === nClean || hay.includes(nClean) || nClean.includes(hay)
    })
    if (exact) return exact
  }
  return null
}

function buildDeliveries(startDateStr, totalDays, scheduleType, holidaySet) {
  const deliveries = []
  let remaining = Math.max(1, Number(totalDays) || 1)
  const [y, m, d] = startDateStr.split('-').map(Number)
  let cur = new Date(Date.UTC(y, m - 1, d))
  let safety = 0

  const toStr = (dt) => dt.toISOString().slice(0, 10)
  const addDay = (dt, n) => new Date(dt.getTime() + n * 86400000)

  if (cur.getUTCDay() === 0 && scheduleType === 'every_day_sat_double' && remaining > 0) {
    const prevSat = toStr(addDay(cur, -1))
    if (!holidaySet.has(prevSat)) {
      deliveries.push({ delivery_date: prevSat, package_quantity: 1 })
      remaining -= 1
    }
    cur = addDay(cur, 1)
  }

  while (remaining > 0 && safety < 365) {
    safety++
    const dateStr = toStr(cur)
    const dow = cur.getUTCDay()

    if (holidaySet.has(dateStr) || dow === 0) {
      cur = addDay(cur, 1)
      continue
    }
    if (dow === 6) {
      if (scheduleType === 'weekdays_only') {
        cur = addDay(cur, 1)
        continue
      }
      if (scheduleType === 'every_day_sat_double') {
        const qty = remaining >= 2 ? 2 : 1
        deliveries.push({ delivery_date: dateStr, package_quantity: qty })
        remaining -= qty
        cur = addDay(cur, 1)
        continue
      }
    }

    deliveries.push({ delivery_date: dateStr, package_quantity: 1 })
    remaining -= 1
    cur = addDay(cur, 1)
  }

  const estimatedEndDate =
    deliveries.length > 0 ? deliveries[deliveries.length - 1].delivery_date : startDateStr

  return { deliveries, estimatedEndDate }
}

async function listAllSupabaseUsers() {
  const emailToId = new Map()
  let page = 1
  while (true) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 1000 })
    if (error) throw error
    const users = data?.users || []
    for (const u of users) {
      if (u.email) emailToId.set(normalizeTR(u.email), u.id)
    }
    if (users.length < 1000) break
    page++
  }
  return emailToId
}

async function listExistingWcOrderNumbers() {
  const existing = new Set()
  let from = 0
  const step = 1000
  while (true) {
    const { data, error } = await supabase
      .from('orders')
      .select('order_number')
      .like('order_number', 'WC-%')
      .range(from, from + step - 1)
    if (error) throw error
    const rows = data || []
    for (const r of rows) existing.add(r.order_number)
    if (rows.length < step) break
    from += step
  }
  return existing
}

async function run() {
  const todayStr = getTodayIstanbulStr()
  console.log(
    `\n=== DIETBOX TAM AKTARIM (${DRY_RUN ? 'DRY-RUN / YAZMASIZ' : 'CANLI'}) | Bugün: ${todayStr}${
      SINCE_DATE ? ` | Başlangıç Filtresi: ${SINCE_DATE}` : ''
    } ===\n`
  )

  const [
    { data: districts = [] },
    { data: neighborhoods = [] },
    { data: blocks = [] },
    existingUsers,
    existingWcOrders,
  ] = await Promise.all([
    supabase.from('districts').select('id, city_id, name').eq('is_active', true),
    supabase.from('neighborhoods').select('id, district_id, name').eq('is_active', true).limit(3000),
    supabase.from('calendar_blocks').select('blocked_date').eq('block_type', 'holiday'),
    listAllSupabaseUsers(),
    listExistingWcOrderNumbers(),
  ])

  const holidaySet = new Set(blocks.map((b) => b.blocked_date))
  console.log(
    `Supabase mevcut üye: ${existingUsers.size} | Mevcut WC-* sipariş: ${existingWcOrders.size}`
  )

  // 1) MÜŞTERİLER
  console.log('\n1) WooCommerce müşterileri çekiliyor...')
  const wcCustomers = await wcFetchAll('customers', {
    orderby: 'registered_date',
    order: 'desc',
    role: 'all',
  })

  let createdUsers = 0
  let skippedUsers = 0

  for (const c of wcCustomers) {
    const email = normalizeTR(c.email)
    if (!email || existingUsers.has(email)) {
      skippedUsers++
      continue
    }

    const fullName =
      `${c.first_name || c.billing?.first_name || ''} ${
        c.last_name || c.billing?.last_name || ''
      }`.trim() ||
      c.username ||
      'DietBox Üyesi'
    const phone = String(c.billing?.phone || '').trim()
    const rawAddress = [c.billing?.address_1, c.billing?.address_2].filter(Boolean).join(' ').trim()
    const dist = matchDistrict([c.billing?.city, c.billing?.address_2, rawAddress], districts)

    if (DRY_RUN) {
      createdUsers++
      continue
    }

    const randomPass = `DbLegacy!${crypto.randomBytes(8).toString('hex')}`
    const { data: created, error: createErr } = await supabase.auth.admin.createUser({
      email,
      password: randomPass,
      email_confirm: true,
      user_metadata: { full_name: fullName, phone, wc_customer_id: c.id },
    })

    if (createErr || !created?.user) {
      skippedUsers++
      continue
    }

    await supabase.from('profiles').upsert(
      {
        id: created.user.id,
        full_name: fullName,
        email,
        phone,
        city: 'İstanbul',
        city_id: dist?.city_id || 1,
        district: dist?.name || '',
        district_id: dist?.id || null,
        full_address: rawAddress,
        company_name: c.billing?.company || '',
        invoice_type: c.billing?.company ? 'corporate' : 'individual',
        needs_password_reset: true,
      },
      { onConflict: 'id' }
    )

    existingUsers.set(email, created.user.id)
    createdUsers++
  }

  // 2) SİPARİŞLER
  console.log('\n2) WooCommerce siparişleri çekiliyor...')
  const orderParams = { orderby: 'date', order: 'desc' }
  if (SINCE_DATE) orderParams.after = `${SINCE_DATE}T00:00:00`

  const wcOrders = await wcFetchAll('orders', orderParams)

  let importedOrders = 0
  let activeOrdersCount = 0
  let pendingPaymentCount = 0
  let completedArchiveCount = 0
  let skippedOrders = 0
  const profileEnriched = new Set()

  for (const o of wcOrders) {
    // Ödenmemiş (pending), iptal, başarısız, iade ve çöp siparişleri atla
    if (
      ['pending', 'cancelled', 'failed', 'refunded', 'trash', 'checkout-draft'].includes(o.status)
    ) {
      skippedOrders++
      continue
    }

    const orderNumber = `WC-${o.id}`
    if (existingWcOrders.has(orderNumber)) {
      skippedOrders++
      continue
    }

    const fullName =
      `${o.billing?.first_name || ''} ${o.billing?.last_name || ''}`.trim() || 'Misafir Müşteri'
    const email = normalizeTR(o.billing?.email) || null
    const phone = String(o.billing?.phone || '').trim() || '-'
    const rawAddress = [o.billing?.address_1, o.billing?.address_2].filter(Boolean).join(' ').trim()

    const tmEntries = parseTmEpoData(o.line_items || [])
    const tmValues = tmEntries.map((e) => e.value)

    let dist = matchDistrict([o.billing?.city, ...tmValues, rawAddress], districts)
    const neigh = matchNeighborhood([...tmValues, rawAddress], dist?.id, neighborhoods)

    if (!dist && neigh?.district_id) {
      dist = districts.find((d) => Number(d.id) === Number(neigh.district_id)) || null
    }

    const pkgBaseTitle =
      (o.line_items || []).map((i) => i.name).filter(Boolean).join(' + ') || 'DietBox Paketi'
    const durationDays = extractDurationDays(pkgBaseTitle, tmEntries)
    const startDate = parseStartDate(o)
    const scheduleType = parseScheduleType(getMeta(o.meta_data, '_billing_wooccm20'))

    const { deliveries, estimatedEndDate } = buildDeliveries(
      startDate,
      durationDays,
      scheduleType,
      holidaySet
    )

    // KRİTİK KURAL: Bitiş tarihi bugünden önceyse WC durumu processing/on-hold olsa bile COMPLETED olur
    const isFutureOrToday = estimatedEndDate >= todayStr
    const isActiveOnHold = isFutureOrToday && o.status === 'on-hold'
    const isStillActive =
      isFutureOrToday && ['processing', 'completed'].includes(o.status)

    const mappedStatus = isActiveOnHold
      ? 'pending_payment'
      : isStillActive
      ? 'active'
      : 'completed'

    const invoiceTypeRaw = normalizeTR(getMeta(o.meta_data, '_billing_wooccm11'))
    const invoiceType =
      invoiceTypeRaw.includes('kurumsal') || o.billing?.company ? 'corporate' : 'individual'
    const tcNo = String(getMeta(o.meta_data, '_billing_wooccm12') || '').trim()
    const genderRaw = normalizeTR(getMeta(o.meta_data, '_billing_wooccm17'))
    const gender = genderRaw.includes('erkek')
      ? 'male'
      : genderRaw.includes('kadın') || genderRaw.includes('kadin')
      ? 'female'
      : null
    const heightCm = Number(getMeta(o.meta_data, '_billing_wooccm18')) || null
    const weightKg =
      Number(String(getMeta(o.meta_data, '_billing_wooccm19')).replace(',', '.')) || null

    const grandTotal = Number(o.total || 0)

    if (DRY_RUN) {
      if (importedOrders < 8) {
        console.log(
          `   [Önizleme] ${orderNumber} (${o.status}) | ${fullName} | ${dist?.name || '-'} / ${
            neigh?.name || '-'
          } | ${startDate} -> ${estimatedEndDate} (${durationDays}g) | ${mappedStatus.toUpperCase()}`
        )
      }
      importedOrders++
      if (isStillActive) activeOrdersCount++
      else if (isActiveOnHold) pendingPaymentCount++
      else completedArchiveCount++
      continue
    }

    const { data: createdOrder, error: ordErr } = await supabase
      .from('orders')
      .insert({
        order_number: orderNumber,
        customer_name: fullName,
        customer_phone: phone,
        customer_email: email,
        city_name: 'İstanbul',
        district_name: dist?.name || o.billing?.city || 'İstanbul',
        neighborhood_id: neigh?.id || null,
        neighborhood_name: neigh?.name || '',
        full_address: rawAddress || '-',
        package_title: pkgBaseTitle.slice(0, 220),
        duration_days: durationDays,
        delivery_schedule_type: scheduleType,
        start_date: startDate,
        estimated_end_date: estimatedEndDate,
        package_subtotal: grandTotal,
        logistics_fee_total: Number(o.shipping_total || 0),
        addons_total: 0,
        grand_total: grandTotal,
        payment_method: o.payment_method === 'bacs' ? 'eft' : 'paytr',
        payment_status: isActiveOnHold ? 'pending' : 'paid',
        height_cm: heightCm,
        weight_kg: weightKg,
        order_note: o.customer_note || null,
        invoice_type: invoiceType,
        invoice_details: {
          ...(invoiceType === 'individual' ? { tcNo } : { companyName: o.billing?.company || '' }),
          wc_order_id: o.id,
          wc_status: o.status,
        },
        status: mappedStatus,
      })
      .select('id')
      .single()

    if (ordErr || !createdOrder) {
      skippedOrders++
      continue
    }

    existingWcOrders.add(orderNumber)

    if ((isStillActive || isActiveOnHold) && !SKIP_DELIVERIES && deliveries.length > 0) {
      const rows = deliveries.map((del) => ({
        order_id: createdOrder.id,
        delivery_date: del.delivery_date,
        package_quantity: del.package_quantity,
        status: isActiveOnHold
          ? 'pending_payment'
          : del.delivery_date < todayStr
          ? 'delivered'
          : 'scheduled',
      }))
      await supabase.from('order_deliveries').insert(rows)
    }

    if (isStillActive) activeOrdersCount++
    else if (isActiveOnHold) pendingPaymentCount++
    else completedArchiveCount++

    const uid = email ? existingUsers.get(email) : null
    if (uid && !profileEnriched.has(uid)) {
      profileEnriched.add(uid)
      const patch = {}
      if (dist) {
        patch.district = dist.name
        patch.district_id = dist.id
      }
      if (neigh) {
        patch.neighborhood = neigh.name
        patch.neighborhood_id = neigh.id
      }
      if (tcNo) patch.tc_no = tcNo
      if (heightCm) patch.height_cm = heightCm
      if (weightKg) patch.weight_kg = weightKg
      if (gender) patch.gender = gender
      if (Object.keys(patch).length > 0) {
        await supabase.from('profiles').update(patch).eq('id', uid)
      }
    }

    importedOrders++
  }

  console.log('\n================= TAM AKTARIM ÖZETİ =================')
  console.log(`Yeni Müşteri     : ${createdUsers} (Atlanan: ${skippedUsers})`)
  console.log(`Toplam Sipariş   : ${importedOrders} (Atlanan: ${skippedOrders})`)
  console.log(`  - Aktif Takvim : ${activeOrdersCount}`)
  console.log(`  - Ödeme Bekl.  : ${pendingPaymentCount}`)
  console.log(`  - Geçmiş Arşiv : ${completedArchiveCount}`)
  console.log('=====================================================\n')
}

run().catch((err) => {
  console.error('HATA:', err.message)
  process.exit(1)
})